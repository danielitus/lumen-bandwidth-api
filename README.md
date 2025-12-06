# Lumen Internet on Demand API Client

TypeScript and Python clients for modifying bandwidth on Lumen Internet on Demand services.

## Project Structure

```
lumen-bandwidth-api/
├── typescript/           # TypeScript client with Teams integration
│   ├── src/
│   │   ├── auth.ts       # OAuth 2.0 authentication
│   │   ├── client.ts     # HTTP client wrapper
│   │   ├── bandwidth.ts  # Bandwidth service
│   │   ├── teams-webhook.ts
│   │   └── index.ts
│   ├── Dockerfile
│   ├── docker-compose.yml
│   ├── package.json
│   └── tsconfig.json
├── python/               # Standalone Python CLI
│   └── modify_bandwidth.py
├── .env.example
└── README.md
```

## Prerequisites

1. **Lumen Account** - Access to [Lumen Control Center](https://www.lumen.com/help/en-us/control-center/apis.html)
2. **API Credentials** - Client ID and Client Secret from Control Center
3. **Docker** and **Docker Compose** (for TypeScript client)

## Setup

```bash
cp .env.example .env
# Edit .env with your credentials
```

### Required Environment Variables

| Variable | Description |
|----------|-------------|
| `LUMEN_CLIENT_ID` | API client ID from Control Center |
| `LUMEN_CLIENT_SECRET` | API client secret from Control Center |
| `LUMEN_CUSTOMER_NUMBER` | Your customer number (e.g., `1-ABCDE`) |
| `LUMEN_ENVIRONMENT` | `test` or `production` |
| `LUMEN_BILLING_ID` | Billing account ID (for modifications) |
| `LUMEN_BILLING_NAME` | Billing account name |
| `LUMEN_CONTACT_NAME` | Order contact name |
| `LUMEN_CONTACT_EMAIL` | Order contact email |
| `LUMEN_CONTACT_PHONE` | Order contact phone |

---

## Python Client

Standalone script with no dependencies (uses only standard library).

### Usage

```bash
cd python

# List all services
python modify_bandwidth.py --list

# Get service details
python modify_bandwidth.py --info <service_id>

# Get available pricing
python modify_bandwidth.py --pricing <service_id>

# Modify bandwidth
python modify_bandwidth.py <service_id> <bandwidth_mbps>

# JSON output (for scripting)
python modify_bandwidth.py --list --json
```

### Examples

```bash
python modify_bandwidth.py --list
python modify_bandwidth.py --info 77132481632
python modify_bandwidth.py --pricing 77132481632
python modify_bandwidth.py 77132481632 1000
```

---

## TypeScript Client

### Running with Docker Compose

```bash
cd typescript

# Build and start
docker compose up --build

# Run in background
docker compose up -d --build

# View logs
docker compose logs -f

# Stop
docker compose down
```

### Teams Integration

The TypeScript client includes a Microsoft Teams webhook for bandwidth management via chat.

#### Teams Commands

| Command | Description |
|---------|-------------|
| `list` | List all services |
| `search [query]` | Search services by name/ID |
| `details [id]` | Show service details |
| `get` | Get current service status |
| `set [value]` | Set bandwidth (e.g., `set 1000`) |
| `help` | Show commands |

#### Setup Teams Webhook

1. Start the server: `docker compose up --build`
2. Expose publicly (ngrok, cloud deployment, etc.)
3. In Teams: Channel Settings → Connectors → Outgoing Webhook
4. Set callback URL to `https://your-domain.com/api/messages`
5. Copy the security token to `TEAMS_WEBHOOK_SECRET` in `.env`

### CLI Mode (Without Teams)

```env
TEAMS_WEBHOOK_ENABLED=false
LUMEN_SERVICE_ID=your_service_id
LUMEN_NEW_BANDWIDTH=1000
```

```bash
docker compose up --build
```

---

## Valid Bandwidth Values

50, 100, 200, 500, 1000, 5000, 10000 Mbps

---

## API Endpoints

OAuth:
- Test: `https://api-test.lumen.com/oauth/v2/token`
- Production: `https://api.lumen.com/oauth/v2/token`

API:
- `GET /ProductInventory/v1/inventory` - List services
- `GET /Product/v1/price` - Get pricing
- `POST /Product/v1/priceRequest` - Create quote
- `POST /Customer/v3/Ordering/orderRequest` - Submit order

See [Lumen Developer Center](https://developer.lumen.com/apis/internet-on-demand) for full documentation.

---

## Troubleshooting

### Authentication Failed
- Verify `LUMEN_CLIENT_ID` and `LUMEN_CLIENT_SECRET`
- Ensure API key is activated in Control Center
- Check `LUMEN_ENVIRONMENT` matches your credentials

### Intermittent 403 Errors
Both clients include retry logic with exponential backoff.

### Docker Issues
```bash
docker compose down
docker compose build --no-cache
docker compose up
```

---

## Resources

- [Lumen Developer Center](https://developer.lumen.com/apis/internet-on-demand)
- [Control Center APIs](https://www.lumen.com/help/en-us/control-center/apis.html)
- [Teams Outgoing Webhooks](https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-outgoing-webhook)
