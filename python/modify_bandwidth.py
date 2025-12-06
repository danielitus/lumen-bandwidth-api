#!/usr/bin/env python3
"""
Lumen Internet on Demand - Bandwidth Modification Script

Usage:
    python modify_bandwidth.py <service_id> <bandwidth_mbps>
    python modify_bandwidth.py --list
    python modify_bandwidth.py --info <service_id>

Environment variables required:
    LUMEN_CLIENT_ID       - Your API client ID from Control Center
    LUMEN_CLIENT_SECRET   - Your API client secret from Control Center
    LUMEN_CUSTOMER_NUMBER - Your Lumen customer number (BusOrg number, e.g., "1-ABCDE")
    LUMEN_BILLING_ID      - Your billing account ID (e.g., "5-RHQBGCGK")
    LUMEN_ENVIRONMENT     - 'test' or 'production' (default: test)
"""

import os
import sys
import argparse
import base64
import uuid
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import json
from pathlib import Path
from urllib.parse import quote
from typing import Any

# Retry settings
MAX_RETRIES = 3
RETRY_DELAY = 2  # seconds


def load_env_file(env_path: str = ".env") -> None:
    """Load environment variables from a .env file."""
    env_file = Path(env_path)
    if not env_file.exists():
        return

    with open(env_file) as f:
        for line in f:
            line = line.strip()
            # Skip empty lines and comments
            if not line or line.startswith("#"):
                continue
            # Parse KEY=value
            if "=" in line:
                key, _, value = line.partition("=")
                key = key.strip()
                value = value.strip()
                # Remove surrounding quotes if present
                if (value.startswith('"') and value.endswith('"')) or \
                   (value.startswith("'") and value.endswith("'")):
                    value = value[1:-1]
                # Only set if not already in environment
                if key not in os.environ:
                    os.environ[key] = value


# Load .env file on import (check current dir first, then parent)
load_env_file(".env")
load_env_file("../.env")

# OAuth endpoints
AUTH_ENDPOINTS = {
    "test": "https://api-test.lumen.com/oauth/v2/token",
    "production": "https://api.lumen.com/oauth/v2/token",
}

# API base URLs (must match the OAuth environment)
API_BASE_URLS = {
    "test": "https://api-test.lumen.com",
    "production": "https://api.lumen.com",
}

# Valid bandwidth values (Mbps)
VALID_BANDWIDTHS = ["50 Mbps", "100 Mbps", "200 Mbps", "500 Mbps", "1000 Mbps", "5000 Mbps", "10000 Mbps"]


def print_table(headers: list[str], rows: list[list[str]], min_widths: list[int] = None) -> None:
    """Print a formatted ASCII table."""
    if not rows:
        return

    # Calculate column widths
    widths = [len(h) for h in headers]
    for row in rows:
        for i, cell in enumerate(row):
            if i < len(widths):
                widths[i] = max(widths[i], len(str(cell)))

    # Apply minimum widths if specified
    if min_widths:
        for i, mw in enumerate(min_widths):
            if i < len(widths):
                widths[i] = max(widths[i], mw)

    # Print header
    header_line = "  ".join(h.ljust(widths[i]) for i, h in enumerate(headers))
    print(header_line)
    print("-" * len(header_line))

    # Print rows
    for row in rows:
        cells = [str(cell).ljust(widths[i]) if i < len(widths) else str(cell) for i, cell in enumerate(row)]
        print("  ".join(cells))


def format_service_info(service: dict, compact: bool = False) -> str:
    """Format service details for human-readable output."""
    lines = []

    # Key fields to display prominently
    svc_id = service.get("serviceId", "N/A")
    svc_name = service.get("serviceName", "N/A")
    product_name = service.get("productName", "N/A")
    svc_type = service.get("serviceType", "N/A")

    # Location info
    location = service.get("location", {})
    address = location.get("streetAddress", "")
    city = location.get("city", "")
    state = location.get("stateOrProvince", "")
    country = location.get("country", "")
    postcode = location.get("postcode", "")
    master_site_id = location.get("masterSiteid", location.get("masterSiteId", ""))

    # Billing info
    billing = service.get("billingAccount", {})
    billing_id = billing.get("id", "")
    billing_name = billing.get("name", "")

    # Extract key characteristics from product
    product = service.get("product", {})
    characteristics = {}
    for char in product.get("productCharacteristic", []):
        name = char.get("name", "")
        value = char.get("value", "")
        if value:  # Only include non-empty values
            characteristics[name] = value

    # Build output
    lines.append(f"Service ID:      {svc_id}")
    lines.append(f"Service Name:    {svc_name}")
    lines.append(f"Product:         {product_name}")
    lines.append(f"Type:            {svc_type}")
    lines.append(f"Status:          {product.get('status', service.get('status', 'N/A'))}")
    lines.append("")

    # Bandwidth section
    lines.append("BANDWIDTH")
    lines.append("-" * 40)
    lines.append(f"  Current:       {characteristics.get('Bandwidth', 'N/A')}")
    lines.append(f"  Peak Rate:     {characteristics.get('Peak Data Rate', 'N/A')} {characteristics.get('Peak Data Rate Unit of Measure', 'Mbps')}")
    lines.append(f"  Committed:     {characteristics.get('Committed Data Rate', 'N/A')} {characteristics.get('Committed Data Rate Unit of Measure', 'Mbps')}")
    lines.append("")

    # Billing section
    lines.append("BILLING")
    lines.append("-" * 40)
    lines.append(f"  Account:       {billing_id}")
    lines.append(f"  Name:          {billing_name}")
    lines.append(f"  Method:        {characteristics.get('Billing Method', 'N/A')}")
    lines.append(f"  Recurrence:    {characteristics.get('Billing Recurrence', 'N/A')}")
    lines.append(f"  Hourly Rate:   ${characteristics.get('Billing Recurrence Rate', 'N/A')}")
    lines.append("")

    # Location section
    lines.append("LOCATION")
    lines.append("-" * 40)
    lines.append(f"  Address:       {address}")
    lines.append(f"  City:          {city}, {state} {postcode}")
    lines.append(f"  Country:       {country}")
    lines.append(f"  Master Site:   {master_site_id}")
    lines.append("")

    # Network section
    lines.append("NETWORK")
    lines.append("-" * 40)
    lines.append(f"  Routing:       {characteristics.get('Routing Options', characteristics.get('WAN Routing Protocol', 'N/A'))}")
    lines.append(f"  WAN Subnet:    {characteristics.get('wanIpv4Subnet', characteristics.get('Assigned WAN Internet Protocol Network', 'N/A'))}")
    lines.append(f"  Provider IP:   {characteristics.get('wanIpv4ProviderIp', 'N/A')}")
    lines.append(f"  Customer IP:   {characteristics.get('wanIpv4CustomerIp', characteristics.get('IPV4 Customer Assigned Internet Potocol Address', 'N/A'))}")
    lines.append(f"  CE VLAN:       {characteristics.get('CE Virtual Local Area Network', 'N/A')}")
    lines.append(f"  UNI Service:   {characteristics.get('UNI Service ID', 'N/A')}")
    lines.append("")

    # BGP section if applicable
    if characteristics.get('Routing Options') == 'BGP' or characteristics.get('WAN Routing Protocol') == 'BGP':
        lines.append("BGP CONFIGURATION")
        lines.append("-" * 40)
        lines.append(f"  AS Source:     {characteristics.get('BGP As Source', 'N/A')}")
        lines.append(f"  Customer ASN:  {characteristics.get('Customer BGP As Number', 'N/A')}")
        lines.append(f"  Auth Required: {characteristics.get('Authentication Required', 'N/A')}")
        lines.append(f"  Auth Key:      {characteristics.get('Authentication Key', '***')}")
        lines.append(f"  Prefixes:      {characteristics.get('Announce Prefixes', characteristics.get('IPV4 Advertised Routes', 'N/A'))}")
        lines.append(f"  Maintainer:    {characteristics.get('IPV4 Maintainer', 'N/A')}")
        lines.append(f"  Route Set:     {characteristics.get('IPV4 Object As Set Route Set', 'N/A')}")
        lines.append("")

    # Dates section
    lines.append("DATES")
    lines.append("-" * 40)
    install_date = characteristics.get('Install Date', '')
    bill_start = characteristics.get('Bill Start Date', '')
    if install_date:
        lines.append(f"  Installed:     {install_date[:10] if install_date else 'N/A'}")
    if bill_start:
        lines.append(f"  Bill Start:    {bill_start[:10] if bill_start else 'N/A'}")
    lines.append("")

    # IDs section
    lines.append("IDENTIFIERS")
    lines.append("-" * 40)
    lines.append(f"  Service ID:    {svc_id}")
    lines.append(f"  Product ID:    {characteristics.get('ProductInstanceId', 'N/A')}")
    lines.append(f"  GPID:          {characteristics.get('GPID', 'N/A')}")
    lines.append(f"  Service Alias: {characteristics.get('Service Alias', 'N/A')}")
    lines.append(f"  Customer Name: {characteristics.get('Customer Service Name', 'N/A')}")

    return "\n".join(lines)


class LumenAPIError(Exception):
    """Custom exception for Lumen API errors."""
    pass


def get_access_token(client_id: str, client_secret: str, environment: str) -> str:
    """Authenticate with Lumen OAuth and return access token."""
    auth_url = AUTH_ENDPOINTS[environment]
    credentials = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()

    request = Request(
        auth_url,
        data=b"grant_type=client_credentials",
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Authorization": f"Basic {credentials}",
        },
        method="POST",
    )

    try:
        with urlopen(request) as response:
            data = json.loads(response.read().decode())
            return data["access_token"]
    except HTTPError as e:
        error_body = e.read().decode()
        raise LumenAPIError(f"Authentication failed: {e.code} - {error_body}")
    except URLError as e:
        raise LumenAPIError(f"Connection failed: {e.reason}")


def api_request(
    method: str,
    path: str,
    token: str,
    environment: str,
    body: dict = None,
    headers: dict = None,
) -> dict:
    """Make an authenticated API request."""
    base_url = API_BASE_URLS[environment]
    url = f"{base_url}{path}"

    req_headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    if headers:
        req_headers.update(headers)

    data = json.dumps(body).encode() if body else None

    request = Request(url, data=data, headers=req_headers, method=method)

    last_error = None
    for attempt in range(MAX_RETRIES):
        try:
            with urlopen(request) as response:
                if response.status == 204:
                    return {}
                return json.loads(response.read().decode())
        except HTTPError as e:
            error_body = e.read().decode()
            # Retry on 403 (intermittent auth issues) or 5xx errors
            if e.code in (403, 500, 502, 503, 504) and attempt < MAX_RETRIES - 1:
                wait_time = RETRY_DELAY * (attempt + 1)
                print(f"  Retrying in {wait_time}s... (attempt {attempt + 2}/{MAX_RETRIES})")
                time.sleep(wait_time)
                # Recreate request for retry
                request = Request(url, data=data, headers=req_headers, method=method)
                last_error = e
                continue

            error_msg = f"API request failed: {e.code}"
            if error_body:
                error_msg += f" - {error_body}"
            error_msg += f"\n  URL: {url}"
            error_msg += f"\n  Method: {method}"
            if e.code == 403:
                error_msg += "\n  Hint: Check LUMEN_CUSTOMER_NUMBER and API key permissions"
            raise LumenAPIError(error_msg)
        except URLError as e:
            if attempt < MAX_RETRIES - 1:
                wait_time = RETRY_DELAY * (attempt + 1)
                print(f"  Connection error, retrying in {wait_time}s...")
                time.sleep(wait_time)
                request = Request(url, data=data, headers=req_headers, method=method)
                last_error = e
                continue
            raise LumenAPIError(f"Connection failed: {e.reason}")

    # Should not reach here, but just in case
    if last_error:
        raise LumenAPIError(f"Failed after {MAX_RETRIES} attempts: {last_error}")


def list_inventory(token: str, customer_number: str, environment: str, service_type: str = "Internet On-Demand"):
    """List all services in inventory. Returns raw API response."""
    headers = {"x-customer-number": customer_number}
    # serviceType is required - use "Internet On-Demand" for IoD services
    path = f"/ProductInventory/v1/inventory?serviceType={service_type.replace(' ', '%20')}"
    return api_request("GET", path, token, environment, headers=headers)


def get_service_details(service_id: str, token: str, customer_number: str, environment: str) -> dict:
    """Get details for a specific service."""
    headers = {"x-customer-number": customer_number}
    # Use query parameter to filter by serviceId (URL-encoded for special chars like /)
    encoded_service_id = quote(service_id, safe='')
    path = f"/ProductInventory/v1/inventory?serviceType=Internet%20On-Demand&serviceId={encoded_service_id}"
    result = api_request("GET", path, token, environment, headers=headers)

    # Extract the service from the response
    if isinstance(result, dict):
        services = result.get("serviceInventory", [])
        if services and len(services) > 0:
            return services[0]
    return result


def get_available_pricing(
    token: str,
    customer_number: str,
    environment: str,
    master_site_id: str,
    service_id: str = None,
) -> list:
    """Get available bandwidth options and pricing for a location."""
    headers = {"x-customer-number": customer_number}
    # URL-encode masterSiteId and serviceId in case they contain special characters
    encoded_site_id = quote(master_site_id, safe='')
    path = f"/Product/v1/price?masterSiteId={encoded_site_id}&productCode=718"
    if service_id:
        encoded_service_id = quote(service_id, safe='')
        path += f"&serviceId={encoded_service_id}"
    result = api_request("GET", path, token, environment, headers=headers)
    return result.get("pricePerSpeed", result.get("pricing", []))


def create_price_request(
    token: str,
    customer_number: str,
    environment: str,
    master_site_id: str,
    speed: str,
    service_id: str = None,
    partner_id: str = None,
) -> dict:
    """Create a pricing request and get a quote ID."""
    headers = {"x-customer-number": customer_number}

    body = {
        "sourceSystem": "NaaS ExternalApi",
        "customerPriceRequestDescription": "NaaS Price Request",
        "customerNumber": customer_number,
        "currencyCode": "USD",
        "masterSiteId": master_site_id,
        "productCode": "718",
        "productName": "Internet On-Demand",
        "speed": speed,
    }

    if partner_id:
        body["partnerId"] = partner_id
    if service_id:
        body["serviceId"] = service_id

    return api_request("POST", "/Product/v1/priceRequest", token, environment, body=body, headers=headers)


def modify_bandwidth(
    token: str,
    customer_number: str,
    environment: str,
    billing_id: str,
    billing_name: str,
    service_id: str,
    quote_id: str,
    contact_name: str,
    contact_email: str,
    contact_phone: str,
) -> dict:
    """Submit an order to modify bandwidth."""
    external_id = f"EXT-{uuid.uuid4().hex[:12].upper()}"

    body = {
        "externalId": external_id,
        "billingAccount": {
            "id": billing_id,
            "name": billing_name
        },
        "channel": [
            {
                "id": "99",
                "name": "NaaS ExternalApi"
            }
        ],
        "note": [
            {
                "text": "Bandwidth modification via API"
            }
        ],
        "productOrderItem": [
            {
                "id": service_id,
                "quantity": 1,
                "action": "modify",
                "product": {
                    "id": service_id,
                    "productCharacteristic": [],
                    "productSpecification": {
                        "id": "5001",
                        "name": "NaaS Internet"
                    }
                },
                "productOffering": {
                    "id": "718",
                    "name": "Internet On-Demand"
                }
            }
        ],
        "quote": [
            {
                "id": quote_id,
                "name": "quoteId"
            }
        ],
        "relatedContactInformation": [
            {
                "number": contact_phone,
                "emailAddress": contact_email,
                "role": "Order Contact",
                "organization": billing_name,
                "name": contact_name,
                "numberExtension": ""
            }
        ]
    }

    headers = {"x-customer-number": customer_number}
    return api_request("POST", "/Customer/v3/Ordering/orderRequest", token, environment, body=body, headers=headers)


def format_speed(mbps: int) -> str:
    """Convert integer Mbps to API format string."""
    return f"{mbps} Mbps"


def main():
    parser = argparse.ArgumentParser(
        description="Modify Lumen Internet on Demand bandwidth",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python modify_bandwidth.py 771234567 1000    # Set to 1 Gbps
  python modify_bandwidth.py 771234567 100     # Set to 100 Mbps
  python modify_bandwidth.py --list            # List all services

Environment variables:
  LUMEN_CLIENT_ID        Your API client ID
  LUMEN_CLIENT_SECRET    Your API client secret
  LUMEN_CUSTOMER_NUMBER  Your customer number (e.g., "1-ABCDE")
  LUMEN_BILLING_ID       Your billing account ID
  LUMEN_BILLING_NAME     Your billing account name
  LUMEN_CONTACT_NAME     Order contact name
  LUMEN_CONTACT_EMAIL    Order contact email
  LUMEN_CONTACT_PHONE    Order contact phone
  LUMEN_ENVIRONMENT      'test' or 'production' (default: test)
        """,
    )

    parser.add_argument("service_id", nargs="?", help="Service ID to modify")
    parser.add_argument("bandwidth", nargs="?", type=int, help="New bandwidth in Mbps")
    parser.add_argument("--list", "-l", action="store_true", help="List all services")
    parser.add_argument("--info", "-i", metavar="SERVICE_ID", help="Get service details")
    parser.add_argument("--pricing", "-p", metavar="SERVICE_ID", help="Show available bandwidth options for a service")
    parser.add_argument("--json", "-j", action="store_true", help="Output in JSON format (for scripting)")
    parser.add_argument("--quiet", "-q", action="store_true", help="Suppress status messages")

    args = parser.parse_args()

    # Get credentials from environment
    client_id = os.environ.get("LUMEN_CLIENT_ID")
    client_secret = os.environ.get("LUMEN_CLIENT_SECRET")
    customer_number = os.environ.get("LUMEN_CUSTOMER_NUMBER")
    billing_id = os.environ.get("LUMEN_BILLING_ID")
    billing_name = os.environ.get("LUMEN_BILLING_NAME", "")
    contact_name = os.environ.get("LUMEN_CONTACT_NAME", "")
    contact_email = os.environ.get("LUMEN_CONTACT_EMAIL", "")
    contact_phone = os.environ.get("LUMEN_CONTACT_PHONE", "")
    environment = os.environ.get("LUMEN_ENVIRONMENT", "test")

    if not client_id or not client_secret:
        print("Error: LUMEN_CLIENT_ID and LUMEN_CLIENT_SECRET are required")
        sys.exit(1)

    if not customer_number:
        print("Error: LUMEN_CUSTOMER_NUMBER is required (e.g., '1-ABCDE')")
        sys.exit(1)

    if environment not in ("test", "production"):
        print(f"Error: LUMEN_ENVIRONMENT must be 'test' or 'production'")
        sys.exit(1)

    # Helper to check if we should print status messages
    quiet = args.json or args.quiet

    try:
        # Authenticate
        if not quiet:
            print(f"Authenticating with Lumen ({environment})...", file=sys.stderr)
            print(f"  API Base: {API_BASE_URLS[environment]}", file=sys.stderr)
            print(f"  Customer: {customer_number}", file=sys.stderr)
        token = get_access_token(client_id, client_secret, environment)
        if not quiet:
            print("Authentication successful\n", file=sys.stderr)

        # List services
        if args.list:
            if not quiet:
                print("Fetching inventory...", file=sys.stderr)
            response = list_inventory(token, customer_number, environment)

            # Debug: show raw response structure
            if os.environ.get("DEBUG"):
                print("Raw response:", json.dumps(response, indent=2), file=sys.stderr)

            # Handle different response structures
            if isinstance(response, dict):
                services = (
                    response.get("serviceInventory") or
                    response.get("inventory") or
                    response.get("services") or
                    []
                )
                if not services and "serviceId" in response:
                    # Single service returned as dict
                    services = [response]
            elif isinstance(response, list):
                services = response
            else:
                print(f"Unexpected response type: {type(response)}", file=sys.stderr)
                print(f"Response: {response}", file=sys.stderr)
                return

            if args.json:
                print(json.dumps(services, indent=2))
                return

            if not services:
                print("No services found.")
                return

            print(f"\nFound {len(services)} service(s):\n")

            # Build table rows
            rows = []
            for svc in services:
                if isinstance(svc, str):
                    rows.append([svc, "(ID only)", "", ""])
                elif isinstance(svc, dict):
                    svc_id = svc.get("serviceId", svc.get("id", "N/A"))
                    name = svc.get("serviceName", svc.get("name", "N/A"))
                    status = svc.get("status", svc.get("serviceStatus", "N/A"))

                    # Extract bandwidth from productCharacteristic or product.productCharacteristic
                    speed = "N/A"
                    chars = svc.get("productCharacteristic", [])
                    if not chars:
                        chars = svc.get("product", {}).get("productCharacteristic", [])
                    for char in chars:
                        if char.get("name") == "Bandwidth":
                            speed = char.get("value", "N/A")
                            break

                    # Truncate name if too long
                    if len(name) > 35:
                        name = name[:32] + "..."

                    rows.append([svc_id, name, speed, status])

            print_table(
                ["Service ID", "Name", "Bandwidth", "Status"],
                rows,
                min_widths=[15, 25, 10, 10]
            )
            return

        # Get service info
        if args.info:
            if not quiet:
                print(f"Fetching service {args.info}...", file=sys.stderr)
            service = get_service_details(args.info, token, customer_number, environment)

            if args.json:
                print(json.dumps(service, indent=2))
                return

            print(f"\n{format_service_info(service)}")
            return

        # Get available pricing
        if args.pricing:
            if not quiet:
                print(f"Fetching service {args.pricing}...", file=sys.stderr)
            service = get_service_details(args.pricing, token, customer_number, environment)

            location = service.get("location", {})
            master_site_id = location.get("masterSiteid") or location.get("masterSiteId")

            if not master_site_id:
                print("Error: Could not find masterSiteId for this service", file=sys.stderr)
                sys.exit(1)

            if not quiet:
                print(f"  Location: {location.get('city', 'N/A')}, {location.get('stateOrProvince', 'N/A')}", file=sys.stderr)

            # Get UNI Service ID if available (for M-UNI connections)
            uni_service_id = None
            for char in service.get("product", {}).get("productCharacteristic", []):
                if char.get("name") == "UNI Service ID":
                    uni_service_id = char.get("value")
                    break

            if uni_service_id and not quiet:
                print(f"  UNI Service ID: {uni_service_id}", file=sys.stderr)

            if not quiet:
                print(f"\nFetching available bandwidth options...", file=sys.stderr)
                print(f"  Master Site ID: {master_site_id}", file=sys.stderr)

            # Try with UNI Service ID first, then fall back to regular service ID
            effective_service_id = uni_service_id or args.pricing
            if not quiet:
                print(f"  Using Service ID: {effective_service_id}", file=sys.stderr)

            try:
                pricing = get_available_pricing(token, customer_number, environment, master_site_id, effective_service_id)
            except LumenAPIError as e:
                # If pricing with service ID fails, try without it
                if not quiet:
                    print(f"  Warning: Pricing with serviceId failed, trying without...", file=sys.stderr)
                try:
                    pricing = get_available_pricing(token, customer_number, environment, master_site_id, None)
                except LumenAPIError as e2:
                    print(f"Error getting pricing: {e2}", file=sys.stderr)
                    return

            if args.json:
                print(json.dumps(pricing, indent=2))
                return

            if not pricing:
                print("No pricing options found.")
                return

            print(f"\nAvailable Bandwidth Options for {args.pricing}:\n")

            # Build table rows
            rows = []
            for price in pricing:
                speed = price.get("speed", price.get("displayValue", "N/A"))
                rate = price.get("price", "N/A")
                term = price.get("term", "N/A")
                rows.append([speed, f"${rate}" if rate != "N/A" else rate, term])

            print_table(
                ["Bandwidth", "Hourly Rate", "Term"],
                rows,
                min_widths=[15, 12, 10]
            )
            return

        # Modify bandwidth
        if not args.service_id or args.bandwidth is None:
            parser.print_help()
            sys.exit(1)

        if not billing_id:
            print("Error: LUMEN_BILLING_ID is required to modify bandwidth")
            sys.exit(1)

        speed = format_speed(args.bandwidth)
        if speed not in VALID_BANDWIDTHS:
            print(f"Error: Invalid bandwidth {args.bandwidth} Mbps")
            print(f"Valid values: 50, 100, 200, 500, 1000, 5000, 10000 Mbps")
            sys.exit(1)

        # Step 1: Get service details to find masterSiteId
        print(f"Fetching service details for {args.service_id}...")
        service = get_service_details(args.service_id, token, customer_number, environment)

        # masterSiteId is in location.masterSiteid (note lowercase 'id')
        location = service.get("location", {})
        master_site_id = (
            location.get("masterSiteid") or
            location.get("masterSiteId") or
            service.get("masterSiteId") or
            service.get("locationId") or
            ""
        )

        if not master_site_id:
            print("Error: Could not find masterSiteId for this service")
            print("Service details:", json.dumps(service, indent=2))
            sys.exit(1)

        print(f"  Location: {location.get('city', 'N/A')}, {location.get('stateOrProvince', 'N/A')}")
        print(f"  Master Site ID: {master_site_id}")

        # Step 2: Create price request (quote)
        print(f"\nRequesting quote for {speed}...")
        quote_response = create_price_request(
            token=token,
            customer_number=customer_number,
            environment=environment,
            master_site_id=master_site_id,
            speed=speed,
            service_id=args.service_id,
        )

        quote_id = quote_response.get("id")
        if not quote_id:
            print("Error: Failed to get quote ID")
            print("Response:", json.dumps(quote_response, indent=2))
            sys.exit(1)

        print(f"Quote ID: {quote_id}")

        # Show pricing
        prices = quote_response.get("price", [])
        for price in prices:
            print(f"  {price.get('speed')}: {price.get('price')} ({price.get('term')})")

        # Step 3: Submit modify order
        print(f"\nSubmitting bandwidth modification order...")
        order_response = modify_bandwidth(
            token=token,
            customer_number=customer_number,
            environment=environment,
            billing_id=billing_id,
            billing_name=billing_name or customer_number,
            service_id=args.service_id,
            quote_id=quote_id,
            contact_name=contact_name or "API User",
            contact_email=contact_email or "api@example.com",
            contact_phone=contact_phone or "0000000000",
        )

        print("\nBandwidth modification submitted!")
        print("-" * 50)
        print(f"  Order ID:     {order_response.get('id', 'N/A')}")
        print(f"  External ID:  {order_response.get('externalId', 'N/A')}")
        print(f"  Colorless Key: {order_response.get('colorlessKey', 'N/A')}")
        print(f"  Service ID:   {args.service_id}")
        print(f"  New Speed:    {speed}")
        print("\nNote: Bandwidth update typically takes less than 5 minutes.")
        print("Check webhooks or use --info to verify the change.")

    except LumenAPIError as e:
        print(f"Error: {e}")
        sys.exit(1)
    except KeyboardInterrupt:
        print("\nCancelled.")
        sys.exit(130)


if __name__ == "__main__":
    main()
