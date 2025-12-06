# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TypeScript client library for modifying bandwidth on Lumen Internet on Demand services, with Microsoft Teams integration and a standalone Python CLI.

## Build & Run Commands

```bash
# TypeScript - Build and run
npm install
npm run build        # Compile TypeScript to dist/
npm start            # Run compiled version
npm run dev          # Run with ts-node (development)

# Docker
docker compose up --build          # Build and start webhook server
docker compose up -d --build       # Run in background
docker compose logs -f             # Follow logs
docker compose down                # Stop

# Python CLI (no dependencies required)
python modify_bandwidth.py --list                    # List services
python modify_bandwidth.py --info <service_id>      # Service details
python modify_bandwidth.py --pricing <service_id>   # Available bandwidth options
python modify_bandwidth.py <service_id> <bandwidth> # Modify bandwidth
python modify_bandwidth.py --json --list            # JSON output for scripting
```

## Architecture

### TypeScript Library (src/)

- **auth.ts**: OAuth 2.0 client credentials flow with token caching (60s before expiry)
- **client.ts**: HTTP client wrapper with Bearer token authentication
- **bandwidth.ts**: Service abstraction for listing/searching/modifying bandwidth
- **teams-webhook.ts**: Teams outgoing webhook handler with HMAC validation
- **index.ts**: Entry point - runs as webhook server or CLI based on `TEAMS_WEBHOOK_ENABLED`

### Python CLI (modify_bandwidth.py)

Standalone script using only standard library. Both TypeScript and Python implement the same Lumen API workflow:
1. OAuth authentication
2. Inventory listing via `GET /ProductInventory/v1/inventory?serviceType=Internet%20On-Demand`
3. Service details via `GET /ProductInventory/v1/inventory?serviceType=Internet%20On-Demand&serviceId={id}`
4. Pricing via `GET /Product/v1/price?masterSiteId={id}&productCode=718`
5. Price quoting via `POST /Product/v1/priceRequest`
6. Order submission via `POST /Customer/v3/Ordering/orderRequest`

All API requests require `x-customer-number` header. Includes retry logic for intermittent 403 errors (3 retries with exponential backoff).

### API Environments

- Test: `https://api-test.lumen.com`
- Production: `https://api.lumen.com`

OAuth and API calls must use the same environment.

## Key Configuration

Required environment variables (see `.env.example`):
- `LUMEN_CLIENT_ID`, `LUMEN_CLIENT_SECRET` - API credentials from Lumen Control Center
- `LUMEN_CUSTOMER_NUMBER` - BusOrg number (e.g., "1-ABCDE")
- `LUMEN_ENVIRONMENT` - "test" or "production"
- `TEAMS_WEBHOOK_SECRET` - For Teams integration (HMAC validation)

## Valid Bandwidth Values

50, 100, 200, 500, 1000, 5000, 10000 Mbps

## API Documentation

Use only https://developer.lumen.com/apis/internet-on-demand for endpoint reference.
