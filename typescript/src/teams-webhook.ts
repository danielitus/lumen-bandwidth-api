import * as http from 'http';
import * as crypto from 'crypto';
import { BandwidthService, BandwidthModifyConfig, VALID_BANDWIDTHS, Service } from './bandwidth';

interface TeamsMessage {
  type: string;
  text: string;
  from: {
    name: string;
  };
  channelData?: {
    teamsChannelId?: string;
    teamsTeamId?: string;
  };
}

interface TeamsResponse {
  type: string;
  text: string;
}

export interface WebhookConfig {
  port: number;
  secret: string;
  bandwidthService: BandwidthService;
  serviceId: string;
  billingConfig?: BandwidthModifyConfig;
}

function getBandwidthFromService(service: Service): string {
  const characteristics = service.product?.productCharacteristic || [];
  for (const char of characteristics) {
    if (char.name === 'Bandwidth') {
      return char.value;
    }
  }
  return 'N/A';
}

interface ParsedCommand {
  action: string;
  value?: number;
  query?: string;
}

function validateHmac(
  body: string,
  authHeader: string | undefined,
  secret: string
): boolean {
  if (!authHeader || !authHeader.startsWith('HMAC ')) {
    return false;
  }

  const providedHmac = authHeader.slice(5);
  const bufSecret = Buffer.from(secret, 'base64');
  const computedHmac = crypto
    .createHmac('sha256', bufSecret)
    .update(body)
    .digest('base64');

  return crypto.timingSafeEqual(
    Buffer.from(providedHmac),
    Buffer.from(computedHmac)
  );
}

function parseCommand(text: string): ParsedCommand | null {
  // Remove bot mention (e.g., "<at>lumen-api</at>")
  const cleanText = text.replace(/<at>.*?<\/at>/gi, '').trim().toLowerCase();

  // Command: "set 1000"
  const setMatch = cleanText.match(/^set\s+(\d+)$/);
  if (setMatch) {
    return { action: 'set', value: parseInt(setMatch[1], 10) };
  }

  // Command: "search <query>" or "find <query>"
  const searchMatch = cleanText.match(/^(?:search|find)\s+(.+)$/);
  if (searchMatch) {
    return { action: 'search', query: searchMatch[1].trim() };
  }

  // Command: "details <id>" or "info <id>" or "show <id>"
  const detailsMatch = cleanText.match(/^(?:details|info|show)\s+(.+)$/);
  if (detailsMatch) {
    return { action: 'details', query: detailsMatch[1].trim() };
  }

  // Command: "list" or "services"
  if (cleanText === 'list' || cleanText === 'services') {
    return { action: 'list' };
  }

  // Command: "get" or "status"
  if (cleanText === 'get' || cleanText === 'status') {
    return { action: 'get' };
  }

  // Command: "help" or empty
  if (cleanText === 'help' || cleanText === '') {
    return { action: 'help' };
  }

  return null;
}

function formatResponse(text: string): TeamsResponse {
  return {
    type: 'message',
    text,
  };
}

async function handleCommand(
  command: ParsedCommand,
  bandwidthService: BandwidthService,
  serviceId: string,
  userName: string,
  billingConfig?: BandwidthModifyConfig
): Promise<string> {
  switch (command.action) {
    case 'set': {
      if (!command.value) {
        return '❌ Please specify a bandwidth value (e.g., "set 1000")';
      }

      if (!VALID_BANDWIDTHS.includes(command.value)) {
        return `❌ Invalid bandwidth. Choose from: ${VALID_BANDWIDTHS.join(', ')} Mbps`;
      }

      if (!billingConfig || !billingConfig.billingId) {
        return '❌ Billing configuration not set. Cannot modify bandwidth.';
      }

      try {
        const result = await bandwidthService.modifyBandwidth(
          serviceId,
          command.value,
          billingConfig
        );
        return `✅ **Bandwidth updated** by ${userName}\n\n` +
          `- **Service ID:** ${serviceId}\n` +
          `- **New Bandwidth:** ${command.value} Mbps\n` +
          `- **Order ID:** ${result.id}\n` +
          `- **Status:** ${result.status || 'Submitted'}`;
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        return `❌ Failed to update bandwidth: ${msg}`;
      }
    }

    case 'get': {
      try {
        const service = await bandwidthService.getServiceDetails(serviceId);
        return `📊 **Current Service Status**\n\n` +
          bandwidthService.formatServiceDetails(service);
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        return `❌ Failed to get service status: ${msg}`;
      }
    }

    case 'list': {
      try {
        const services = await bandwidthService.listServices();
        if (services.length === 0) {
          return '📋 No services found.';
        }

        const serviceList = services
          .slice(0, 10) // Limit to 10 services
          .map((s, i) => `${i + 1}. **${s.serviceName}** (\`${s.serviceId}\`) - ${getBandwidthFromService(s)} - ${s.status}`)
          .join('\n');

        const header = `📋 **Available Services** (${services.length} total)\n\n`;
        const footer = services.length > 10
          ? `\n\n_Showing first 10. Use "search <name>" to find specific services._`
          : '';

        return header + serviceList + footer;
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        return `❌ Failed to list services: ${msg}`;
      }
    }

    case 'search': {
      if (!command.query) {
        return '❌ Please specify a search term (e.g., "search datacenter")';
      }

      try {
        const services = await bandwidthService.searchServicesByName(command.query);
        if (services.length === 0) {
          return `🔍 No services found matching "${command.query}"`;
        }

        const serviceList = services
          .slice(0, 10)
          .map((s, i) => `${i + 1}. **${s.serviceName}** (\`${s.serviceId}\`) - ${getBandwidthFromService(s)} - ${s.status}`)
          .join('\n');

        const header = `🔍 **Search Results for "${command.query}"** (${services.length} found)\n\n`;
        const footer = `\n\n_Use "details <id>" to view full service details._`;

        return header + serviceList + footer;
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        return `❌ Search failed: ${msg}`;
      }
    }

    case 'details': {
      if (!command.query) {
        return '❌ Please specify a service ID (e.g., "details svc-12345")';
      }

      try {
        const service = await bandwidthService.getServiceDetails(command.query);
        return `📄 **Service Details**\n\n` +
          bandwidthService.formatServiceDetails(service);
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        return `❌ Failed to get service details: ${msg}`;
      }
    }

    case 'help':
    default:
      return `**Lumen Bandwidth Bot Commands**\n\n` +
        `| Command | Description |\n` +
        `|---------|-------------|\n` +
        `| **list** | List all available services |\n` +
        `| **search [query]** | Search services by name or ID |\n` +
        `| **details [id]** | Show detailed info for a service |\n` +
        `| **get** | Get current service status |\n` +
        `| **set [value]** | Set bandwidth (e.g., "set 1000") |\n` +
        `| **help** | Show this message |\n\n` +
        `**Valid bandwidth values:** ${VALID_BANDWIDTHS.join(', ')} Mbps\n\n` +
        `_Current service: \`${serviceId}\`_`;
  }
}

export function createWebhookServer(config: WebhookConfig): http.Server {
  const server = http.createServer(async (req, res) => {
    // Health check endpoint
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }

    // Only accept POST to /api/messages
    if (req.method !== 'POST' || req.url !== '/api/messages') {
      res.writeHead(404);
      res.end();
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });

    req.on('end', async () => {
      // Validate HMAC signature
      const authHeader = req.headers['authorization'] as string | undefined;

      if (config.secret && !validateHmac(body, authHeader, config.secret)) {
        console.error('HMAC validation failed');
        res.writeHead(401);
        res.end();
        return;
      }

      try {
        const message: TeamsMessage = JSON.parse(body);
        console.log(`Received message from ${message.from?.name}: ${message.text}`);

        const command = parseCommand(message.text);

        let responseText: string;
        if (command) {
          responseText = await handleCommand(
            command,
            config.bandwidthService,
            config.serviceId,
            message.from?.name || 'Unknown',
            config.billingConfig
          );
        } else {
          responseText = '❓ Unknown command. Type "help" for available commands.';
        }

        const response = formatResponse(responseText);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(response));
      } catch (error) {
        console.error('Error processing message:', error);
        res.writeHead(500);
        res.end(JSON.stringify(formatResponse('❌ Internal server error')));
      }
    });
  });

  return server;
}

export function startWebhookServer(config: WebhookConfig): void {
  const server = createWebhookServer(config);

  server.listen(config.port, () => {
    console.log(`Teams webhook server listening on port ${config.port}`);
    console.log(`Endpoint: http://localhost:${config.port}/api/messages`);
    console.log(`Health check: http://localhost:${config.port}/health`);
  });
}
