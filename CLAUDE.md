# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TypeScript and Python clients for modifying bandwidth on Lumen Internet on Demand services.

## Project Structure

```
lumen-bandwidth-api/
├── typescript/           # TypeScript client with Teams integration
│   ├── src/
│   ├── Dockerfile
│   ├── docker-compose.yml
│   ├── package.json
│   └── tsconfig.json
├── python/               # Standalone Python CLI
│   └── modify_bandwidth.py
├── .env.example
└── README.md
```

## Build & Run Commands

```bash
# TypeScript - Build and run with Docker
cd typescript
docker compose up --build
docker compose down

# Python CLI (no dependencies required)
cd python
python modify_bandwidth.py --list
python modify_bandwidth.py --info <service_id>
python modify_bandwidth.py --pricing <service_id>
python modify_bandwidth.py <service_id> <bandwidth>
python modify_bandwidth.py --json --list    # JSON output
```

## Architecture

### TypeScript Library (typescript/src/)

- **auth.ts**: OAuth 2.0 client credentials flow with token caching
- **client.ts**: HTTP client with `x-customer-number` header and retry logic
- **bandwidth.ts**: Service abstraction for listing/searching/modifying bandwidth
- **teams-webhook.ts**: Teams outgoing webhook handler with HMAC validation
- **index.ts**: Entry point - webhook server or CLI based on `TEAMS_WEBHOOK_ENABLED`

### Python CLI (python/modify_bandwidth.py)

Standalone script using only standard library. Implements the full Lumen API workflow.

### API Workflow (both clients)

1. OAuth authentication
2. `GET /ProductInventory/v1/inventory?serviceType=Internet%20On-Demand`
3. `GET /Product/v1/price?masterSiteId={id}&productCode=718`
4. `POST /Product/v1/priceRequest` - get quote (valid 15 min)
5. `POST /Customer/v3/Ordering/orderRequest` - submit order

All API requests require `x-customer-number` header. Both clients include retry logic for intermittent 403 errors (3 retries with exponential backoff).

## Key Configuration

Required environment variables in `.env` (root directory):
- `LUMEN_CLIENT_ID`, `LUMEN_CLIENT_SECRET` - API credentials
- `LUMEN_CUSTOMER_NUMBER` - BusOrg number (e.g., "1-ABCDE")
- `LUMEN_ENVIRONMENT` - "test" or "production"
- `LUMEN_BILLING_ID`, `LUMEN_BILLING_NAME` - For modifications
- `TEAMS_WEBHOOK_SECRET` - For Teams integration

## Valid Bandwidth Values

50, 100, 200, 500, 1000, 5000, 10000 Mbps

## API Documentation

Use only https://developer.lumen.com/apis/internet-on-demand for endpoint reference.
