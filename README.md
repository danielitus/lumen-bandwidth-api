# Lumen Internet on Demand API Client

A TypeScript client for modifying bandwidth on Lumen Internet on Demand services, with Microsoft Teams integration.

## Prerequisites

1. **Lumen Account** - Access to [Lumen Control Center](https://www.lumen.com/help/en-us/control-center/apis.html)
2. **API Credentials** - Client ID and Client Secret from Control Center
3. **Docker** and **Docker Compose** installed
4. **Public URL** - For Teams webhook (ngrok, Azure, AWS, etc.)

## Getting API Credentials

1. Sign in to [Lumen Control Center](https://controlcenter.lumen.com)
2. Navigate to the APIs section
3. Register for API access if you haven't already
4. Create a new API key to get your `client_id` and `client_secret`

For detailed instructions, see: [Control Center APIs Documentation](https://www.lumen.com/help/en-us/control-center/apis.html)

## Setup

### 1. Clone and Configure

```bash
cd lumen-api
cp .env.example .env
```

### 2. Edit `.env` with Your Credentials

```env
LUMEN_CLIENT_ID=your_client_id_here
LUMEN_CLIENT_SECRET=your_client_secret_here
LUMEN_ENVIRONMENT=test
LUMEN_SERVICE_ID=your_service_id_here
TEAMS_WEBHOOK_ENABLED=true
TEAMS_WEBHOOK_SECRET=your_teams_secret_here
WEBHOOK_PORT=3000
```

| Variable | Description |
|----------|-------------|
| `LUMEN_CLIENT_ID` | Your API client ID from Control Center |
| `LUMEN_CLIENT_SECRET` | Your API client secret from Control Center |
| `LUMEN_ENVIRONMENT` | `test` for sandbox, `production` for live |
| `LUMEN_SERVICE_ID` | The ID of the service to modify |
| `TEAMS_WEBHOOK_ENABLED` | Set to `true` for Teams webhook mode |
| `TEAMS_WEBHOOK_SECRET` | Secret from Teams outgoing webhook setup |
| `WEBHOOK_PORT` | Port for webhook server (default: 3000) |

---

## Teams Integration

### Overview

The bot responds to @mentions in a Teams channel with these commands:

| Command | Description | Example |
|---------|-------------|---------|
| `list` | List all available services | `@lumen-api list` |
| `search [query]` | Search services by name/ID | `@lumen-api search datacenter` |
| `details [id]` | Show detailed service info | `@lumen-api details svc-123` |
| `get` | Get current service status | `@lumen-api get` |
| `set [value]` | Set bandwidth in Mbps | `@lumen-api set 1000` |
| `help` | Show available commands | `@lumen-api help` |

Valid bandwidth values: **1, 50, 100, 500, 1000, 5000, 10000** Mbps

### Step 1: Deploy the Webhook Server

First, start the webhook server and expose it publicly.

#### Option A: Using ngrok (for testing)

```bash
# Terminal 1: Start the server
docker compose up --build

# Terminal 2: Expose with ngrok
ngrok http 3000
```

Copy the ngrok HTTPS URL (e.g., `https://abc123.ngrok.io`)

#### Option B: Deploy to Cloud

Deploy to your preferred cloud provider (Azure, AWS, GCP) and note the public URL.

### Step 2: Create Teams Outgoing Webhook

1. Open **Microsoft Teams**
2. Go to the channel where you want the bot
3. Click **...** (more options) → **Manage channel**
4. Go to **Settings** → **Connectors** → **Edit**
5. Search for **Outgoing Webhook** and click **Configure**
6. Fill in the details:
   - **Name**: `lumen-api` (this is how you'll @mention it)
   - **Callback URL**: `https://your-domain.com/api/messages`
   - **Description**: Lumen bandwidth management bot
7. Click **Create**
8. **Copy the security token** - this is your `TEAMS_WEBHOOK_SECRET`

### Step 3: Update Configuration

Add the secret to your `.env` file:

```env
TEAMS_WEBHOOK_SECRET=the_token_from_teams
```

Restart the server:

```bash
docker compose down
docker compose up --build
```

### Step 4: Test the Bot

In your Teams channel, type:

```
@lumen-api help
```

You should see the available commands.

### Usage Examples

```
@lumen-api help                    → Shows available commands
@lumen-api list                    → Lists all services
@lumen-api search chicago          → Finds services matching "chicago"
@lumen-api details svc-12345       → Shows full details for a service
@lumen-api get                     → Shows current service status
@lumen-api set 1000                → Sets bandwidth to 1 Gbps
```

---

## CLI Mode (Without Teams)

To run a one-off bandwidth change without Teams:

```env
TEAMS_WEBHOOK_ENABLED=false
LUMEN_SERVICE_ID=your_service_id
LUMEN_NEW_BANDWIDTH=1000
```

```bash
docker compose up --build
```

---

## Python Script

A standalone Python script is included for quick bandwidth modifications. No dependencies required (uses only standard library).

### Usage

```bash
# Set environment variables
export LUMEN_CLIENT_ID=your_client_id
export LUMEN_CLIENT_SECRET=your_client_secret
export LUMEN_ENVIRONMENT=test  # or 'production'

# Modify bandwidth
python modify_bandwidth.py <service_id> <bandwidth_mbps>

# List all services
python modify_bandwidth.py --list

# Get service info
python modify_bandwidth.py --info <service_id>
```

### Examples

```bash
# Set bandwidth to 1 Gbps
python modify_bandwidth.py svc-12345 1000

# Set bandwidth to 100 Mbps
python modify_bandwidth.py svc-12345 100

# List available services
python modify_bandwidth.py --list

# Get details for a service
python modify_bandwidth.py --info svc-12345
```

### Valid Bandwidth Values

`1, 50, 100, 500, 1000, 5000, 10000` Mbps

---

## Running with Docker Compose

### Start Webhook Server

```bash
docker compose up --build
```

### Run in Background

```bash
docker compose up -d --build
docker compose logs -f
```

### Stop

```bash
docker compose down
```

### Health Check

```bash
curl http://localhost:3000/health
```

---

## Running Locally (Without Docker)

```bash
npm install
npm run build
npm start
```

Or for development:

```bash
npm run dev
```

---

## Using as a Library

```typescript
import { LumenClient, BandwidthService } from './src';

const client = new LumenClient({
  clientId: 'your_client_id',
  clientSecret: 'your_client_secret',
  environment: 'test',
});

const bandwidthService = new BandwidthService(client);

// List all services
const services = await bandwidthService.listServices();

// Search services by name or ID
const results = await bandwidthService.searchServicesByName('datacenter');

// Get basic service info
const service = await bandwidthService.getService('service-id');

// Get detailed service info (includes location, IP, VLAN, etc.)
const details = await bandwidthService.getServiceDetails('service-id');

// Modify bandwidth
const result = await bandwidthService.modifyBandwidth('service-id', 1000);

// Format service for display
console.log(bandwidthService.formatServiceSummary(service));
console.log(bandwidthService.formatServiceDetails(details));
```

---

## Project Structure

```
lumen-api/
├── src/
│   ├── auth.ts           # OAuth 2.0 authentication
│   ├── client.ts         # HTTP client wrapper
│   ├── bandwidth.ts      # Bandwidth modification service
│   ├── teams-webhook.ts  # Teams outgoing webhook handler
│   └── index.ts          # Main entry point
├── modify_bandwidth.py   # Standalone Python script
├── docker-compose.yml
├── Dockerfile
├── .env.example
├── package.json
└── tsconfig.json
```

---

## API Endpoints

This client uses placeholder endpoint paths. Verify actual endpoints from the [Lumen Developer Center](https://developer.lumen.com/apis/internet-on-demand).

**OAuth Endpoints:**
- Test: `https://api-test.lumen.com/oauth/v2/token`
- Production: `https://api.lumen.com/oauth/v2/token`

**Webhook Endpoint:**
- `POST /api/messages` - Teams webhook handler
- `GET /health` - Health check

---

## Troubleshooting

### Teams Bot Not Responding

1. Check the webhook URL is correct and publicly accessible
2. Verify the `TEAMS_WEBHOOK_SECRET` matches the token from Teams
3. Check server logs: `docker compose logs -f`
4. Test the endpoint: `curl -X POST http://localhost:3000/api/messages`

### Authentication Failed

- Verify `LUMEN_CLIENT_ID` and `LUMEN_CLIENT_SECRET`
- Ensure API key is activated in Control Center
- Check environment setting (`test` vs `production`)

### Invalid Bandwidth Value

Valid values: 1, 50, 100, 500, 1000, 5000, 10000 Mbps

### Docker Issues

```bash
docker compose down
docker compose build --no-cache
docker compose up
```

---

## Security

- HMAC validation ensures requests come from Teams
- Store secrets in `.env` (never commit to git)
- Use HTTPS in production
- The `.gitignore` excludes `.env` files

---

## Resources

- [Lumen Developer Center](https://developer.lumen.com/apis/internet-on-demand)
- [Control Center APIs](https://www.lumen.com/help/en-us/control-center/apis.html)
- [Teams Outgoing Webhooks](https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-outgoing-webhook)
- [ngrok](https://ngrok.com/) - For local testing

---

## Notes

- After February 18, 2026, Lumen will no longer accept non-expiring API keys
- The test environment provides mock responses for development
- Bandwidth changes typically take effect when provisioning is successful
