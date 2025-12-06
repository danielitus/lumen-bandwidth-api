import 'dotenv/config';
import { LumenClient } from './client';
import { BandwidthService, BandwidthModifyConfig, VALID_BANDWIDTHS } from './bandwidth';
import { startWebhookServer } from './teams-webhook';

export { LumenAuth, AuthConfig, TokenResponse } from './auth';
export { LumenClient, ClientConfig } from './client';
export {
  BandwidthService,
  Service,
  ServiceDetails,
  ServiceSearchParams,
  BandwidthModifyConfig,
  OrderResponse,
  VALID_BANDWIDTHS,
} from './bandwidth';
export { createWebhookServer, startWebhookServer } from './teams-webhook';

async function main() {
  const clientId = process.env.LUMEN_CLIENT_ID;
  const clientSecret = process.env.LUMEN_CLIENT_SECRET;
  const customerNumber = process.env.LUMEN_CUSTOMER_NUMBER;
  const environment = (process.env.LUMEN_ENVIRONMENT || 'test') as
    | 'test'
    | 'production';
  const serviceId = process.env.LUMEN_SERVICE_ID;
  const newBandwidth = process.env.LUMEN_NEW_BANDWIDTH;
  const teamsWebhook = process.env.TEAMS_WEBHOOK_ENABLED === 'true';
  const teamsSecret = process.env.TEAMS_WEBHOOK_SECRET || '';
  const webhookPort = parseInt(process.env.WEBHOOK_PORT || '3000', 10);

  // Billing/contact config for bandwidth modifications
  const billingConfig: BandwidthModifyConfig = {
    billingId: process.env.LUMEN_BILLING_ID || '',
    billingName: process.env.LUMEN_BILLING_NAME || '',
    contactName: process.env.LUMEN_CONTACT_NAME || '',
    contactEmail: process.env.LUMEN_CONTACT_EMAIL || '',
    contactPhone: process.env.LUMEN_CONTACT_PHONE || '',
  };

  if (!clientId || !clientSecret) {
    console.error('Error: LUMEN_CLIENT_ID and LUMEN_CLIENT_SECRET are required');
    console.error('See .env.example for required environment variables');
    process.exit(1);
  }

  if (!customerNumber) {
    console.error('Error: LUMEN_CUSTOMER_NUMBER is required');
    process.exit(1);
  }

  const client = new LumenClient({
    clientId,
    clientSecret,
    customerNumber,
    environment,
  });

  const bandwidthService = new BandwidthService(client);

  // Teams webhook server mode
  if (teamsWebhook) {
    if (!serviceId) {
      console.error('Error: LUMEN_SERVICE_ID is required for Teams webhook mode');
      process.exit(1);
    }

    console.log('Starting in Teams webhook mode...');
    startWebhookServer({
      port: webhookPort,
      secret: teamsSecret,
      bandwidthService,
      serviceId,
      billingConfig,
    });
    return;
  }

  // CLI mode: one-off bandwidth change or list services
  if (serviceId && newBandwidth) {
    const bandwidth = parseInt(newBandwidth, 10);

    if (!billingConfig.billingId) {
      console.error('Error: LUMEN_BILLING_ID is required to modify bandwidth');
      process.exit(1);
    }

    console.log(`Modifying bandwidth for service ${serviceId}...`);
    console.log(`New bandwidth: ${bandwidth} Mbps`);

    const result = await bandwidthService.modifyBandwidth(
      serviceId,
      bandwidth,
      billingConfig
    );

    console.log('\nBandwidth modification submitted!');
    console.log('-'.repeat(50));
    console.log(`  Order ID:     ${result.id}`);
    console.log(`  External ID:  ${result.externalId}`);
    console.log(`  Service ID:   ${serviceId}`);
    console.log(`  New Speed:    ${bandwidth} Mbps`);
  } else {
    console.log('Listing available services...\n');
    const services = await bandwidthService.listServices();

    if (services.length === 0) {
      console.log('No services found.');
      return;
    }

    console.log(`Found ${services.length} service(s):\n`);
    console.log('Service ID'.padEnd(20) + 'Name'.padEnd(30) + 'Status');
    console.log('-'.repeat(70));

    for (const svc of services) {
      console.log(
        (svc.serviceId || 'N/A').padEnd(20) +
        (svc.serviceName || 'N/A').padEnd(30) +
        (svc.status || 'N/A')
      );
    }
  }
}

main().catch((error) => {
  console.error('Error:', error.message);
  process.exit(1);
});
