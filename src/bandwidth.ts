import { LumenClient } from './client';
import { v4 as uuidv4 } from 'uuid';

// Service from inventory list
export interface Service {
  serviceId: string;
  serviceName: string;
  productName: string;
  serviceType: string;
  status: string;
  billingAccount?: {
    id: string;
    name: string;
  };
  location?: ServiceLocation;
  product?: ServiceProduct;
}

export interface ServiceLocation {
  masterSiteid?: string;
  masterSiteId?: string;
  streetAddress?: string;
  city?: string;
  stateOrProvince?: string;
  country?: string;
  postcode?: string;
}

export interface ProductCharacteristic {
  name: string;
  valueType: string;
  value: string;
}

export interface ServiceProduct {
  id: string;
  name: string;
  description?: string;
  status?: string;
  productCharacteristic?: ProductCharacteristic[];
}

export interface ServiceDetails extends Service {
  locationProfile?: {
    dataCenter: boolean;
    naasEnabled: boolean;
    market: string;
  };
}

export interface InventoryResponse {
  serviceInventory: Service[];
}

export interface PriceOption {
  speed: string;
  price: string;
  term: string;
  displayValue?: string;
}

export interface PriceResponse {
  pricePerSpeed?: PriceOption[];
  pricing?: PriceOption[];
}

export interface PriceRequestBody {
  sourceSystem: string;
  customerPriceRequestDescription: string;
  customerNumber: string;
  currencyCode: string;
  masterSiteId: string;
  productCode: string;
  productName: string;
  speed: string;
  partnerId?: string;
  serviceId?: string;
}

export interface QuoteResponse {
  id: string;
  price?: PriceOption[];
}

export interface OrderContact {
  name: string;
  emailAddress: string;
  number: string;
  role: string;
  organization: string;
  numberExtension?: string;
}

export interface OrderRequestBody {
  externalId: string;
  billingAccount: {
    id: string;
    name: string;
  };
  channel: Array<{ id: string; name: string }>;
  note: Array<{ text: string }>;
  productOrderItem: Array<{
    id: string;
    quantity: number;
    action: string;
    product: {
      id: string;
      productCharacteristic: unknown[];
      productSpecification: { id: string; name: string };
    };
    productOffering: { id: string; name: string };
  }>;
  quote: Array<{ id: string; name: string }>;
  relatedContactInformation: OrderContact[];
}

export interface OrderResponse {
  id: string;
  externalId: string;
  colorlessKey?: string;
  status?: string;
}

export interface BandwidthModifyConfig {
  billingId: string;
  billingName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
}

export interface ServiceSearchParams {
  name?: string;
  status?: string;
  location?: string;
}

// Valid bandwidth values
export const VALID_BANDWIDTHS = [50, 100, 200, 500, 1000, 5000, 10000];

export class BandwidthService {
  private client: LumenClient;

  constructor(client: LumenClient) {
    this.client = client;
  }

  /**
   * List all Internet On-Demand services in inventory
   */
  async listServices(serviceType = 'Internet On-Demand'): Promise<Service[]> {
    const encodedType = encodeURIComponent(serviceType);
    const response = await this.client.get<InventoryResponse>(
      `/ProductInventory/v1/inventory?serviceType=${encodedType}`
    );
    return response.serviceInventory || [];
  }

  /**
   * Get details for a specific service by ID
   */
  async getServiceDetails(serviceId: string): Promise<ServiceDetails> {
    const encodedId = encodeURIComponent(serviceId);
    const response = await this.client.get<InventoryResponse>(
      `/ProductInventory/v1/inventory?serviceType=Internet%20On-Demand&serviceId=${encodedId}`
    );

    const services = response.serviceInventory || [];
    if (services.length === 0) {
      throw new Error(`Service not found: ${serviceId}`);
    }
    return services[0] as ServiceDetails;
  }

  /**
   * Search services by name or ID (client-side filter)
   */
  async searchServicesByName(query: string): Promise<Service[]> {
    const services = await this.listServices();
    const lowerQuery = query.toLowerCase();

    return services.filter(
      (service) =>
        service.serviceName?.toLowerCase().includes(lowerQuery) ||
        service.serviceId?.toLowerCase().includes(lowerQuery)
    );
  }

  /**
   * Get available bandwidth pricing options for a service location
   */
  async getAvailablePricing(masterSiteId: string, serviceId?: string): Promise<PriceOption[]> {
    const encodedSiteId = encodeURIComponent(masterSiteId);
    let path = `/Product/v1/price?masterSiteId=${encodedSiteId}&productCode=718`;

    if (serviceId) {
      const encodedServiceId = encodeURIComponent(serviceId);
      path += `&serviceId=${encodedServiceId}`;
    }

    const response = await this.client.get<PriceResponse>(path);
    return response.pricePerSpeed || response.pricing || [];
  }

  /**
   * Create a price request (quote) for bandwidth change
   * Quote is valid for 15 minutes
   */
  async createPriceRequest(
    masterSiteId: string,
    speedMbps: number,
    serviceId?: string
  ): Promise<QuoteResponse> {
    const body: PriceRequestBody = {
      sourceSystem: 'NaaS ExternalApi',
      customerPriceRequestDescription: 'NaaS Price Request',
      customerNumber: this.client.getCustomerNumber(),
      currencyCode: 'USD',
      masterSiteId,
      productCode: '718',
      productName: 'Internet On-Demand',
      speed: `${speedMbps} Mbps`,
    };

    if (serviceId) {
      body.serviceId = serviceId;
    }

    return this.client.post<QuoteResponse>('/Product/v1/priceRequest', body as unknown as Record<string, unknown>);
  }

  /**
   * Submit an order to modify bandwidth
   */
  async submitModifyOrder(
    serviceId: string,
    quoteId: string,
    config: BandwidthModifyConfig
  ): Promise<OrderResponse> {
    const externalId = `EXT-${uuidv4().replace(/-/g, '').substring(0, 12).toUpperCase()}`;

    const body: OrderRequestBody = {
      externalId,
      billingAccount: {
        id: config.billingId,
        name: config.billingName,
      },
      channel: [{ id: '99', name: 'NaaS ExternalApi' }],
      note: [{ text: 'Bandwidth modification via API' }],
      productOrderItem: [
        {
          id: serviceId,
          quantity: 1,
          action: 'modify',
          product: {
            id: serviceId,
            productCharacteristic: [],
            productSpecification: { id: '5001', name: 'NaaS Internet' },
          },
          productOffering: { id: '718', name: 'Internet On-Demand' },
        },
      ],
      quote: [{ id: quoteId, name: 'quoteId' }],
      relatedContactInformation: [
        {
          number: config.contactPhone,
          emailAddress: config.contactEmail,
          role: 'Order Contact',
          organization: config.billingName,
          name: config.contactName,
          numberExtension: '',
        },
      ],
    };

    return this.client.post<OrderResponse>('/Customer/v3/Ordering/orderRequest', body as unknown as Record<string, unknown>);
  }

  /**
   * Modify bandwidth for a service (full workflow)
   * 1. Get service details to find masterSiteId
   * 2. Create price request (quote)
   * 3. Submit modify order
   */
  async modifyBandwidth(
    serviceId: string,
    bandwidthMbps: number,
    config: BandwidthModifyConfig
  ): Promise<OrderResponse> {
    // Validate bandwidth
    if (!VALID_BANDWIDTHS.includes(bandwidthMbps)) {
      throw new Error(
        `Invalid bandwidth: ${bandwidthMbps} Mbps. Valid values: ${VALID_BANDWIDTHS.join(', ')} Mbps`
      );
    }

    // Step 1: Get service details
    console.log(`Fetching service details for ${serviceId}...`);
    const service = await this.getServiceDetails(serviceId);

    const masterSiteId = service.location?.masterSiteid || service.location?.masterSiteId;
    if (!masterSiteId) {
      throw new Error('Could not find masterSiteId for this service');
    }

    // Get UNI Service ID if available (for M-UNI connections)
    let uniServiceId: string | undefined;
    const characteristics = service.product?.productCharacteristic || [];
    for (const char of characteristics) {
      if (char.name === 'UNI Service ID') {
        uniServiceId = char.value;
        break;
      }
    }

    console.log(`  Location: ${service.location?.city}, ${service.location?.stateOrProvince}`);
    console.log(`  Master Site ID: ${masterSiteId}`);
    if (uniServiceId) {
      console.log(`  UNI Service ID: ${uniServiceId}`);
    }

    // Step 2: Create price request
    console.log(`\nRequesting quote for ${bandwidthMbps} Mbps...`);
    const quote = await this.createPriceRequest(
      masterSiteId,
      bandwidthMbps,
      uniServiceId || serviceId
    );

    if (!quote.id) {
      throw new Error('Failed to get quote ID from price request');
    }
    console.log(`Quote ID: ${quote.id}`);

    // Step 3: Submit order
    console.log('\nSubmitting bandwidth modification order...');
    const order = await this.submitModifyOrder(serviceId, quote.id, config);

    return order;
  }

  /**
   * Get current bandwidth for a service
   */
  async getCurrentBandwidth(serviceId: string): Promise<string> {
    const service = await this.getServiceDetails(serviceId);
    const characteristics = service.product?.productCharacteristic || [];

    for (const char of characteristics) {
      if (char.name === 'Bandwidth') {
        return char.value;
      }
    }
    return 'Unknown';
  }

  /**
   * Format service for display (simple summary)
   */
  formatServiceSummary(service: Service): string {
    // Extract bandwidth from product characteristics
    let bandwidth = 'N/A';
    const characteristics = service.product?.productCharacteristic || [];
    for (const char of characteristics) {
      if (char.name === 'Bandwidth') {
        bandwidth = char.value;
        break;
      }
    }

    return (
      `**${service.serviceName}**\n` +
      `- ID: \`${service.serviceId}\`\n` +
      `- Bandwidth: ${bandwidth}\n` +
      `- Status: ${service.status}`
    );
  }

  /**
   * Format service details for display
   */
  formatServiceDetails(service: ServiceDetails): string {
    const characteristics: Record<string, string> = {};
    for (const char of service.product?.productCharacteristic || []) {
      if (char.value) {
        characteristics[char.name] = char.value;
      }
    }

    let details =
      `**${service.serviceName}**\n\n` +
      `| Property | Value |\n` +
      `|----------|-------|\n` +
      `| ID | \`${service.serviceId}\` |\n` +
      `| Bandwidth | ${characteristics['Bandwidth'] || 'N/A'} |\n` +
      `| Status | ${service.product?.status || service.status} |`;

    if (service.location?.city) {
      details += `\n| Location | ${service.location.city}, ${service.location.stateOrProvince} |`;
    }
    if (characteristics['wanIpv4Subnet']) {
      details += `\n| WAN Subnet | ${characteristics['wanIpv4Subnet']} |`;
    }
    if (characteristics['CE Virtual Local Area Network']) {
      details += `\n| VLAN | ${characteristics['CE Virtual Local Area Network']} |`;
    }
    if (characteristics['UNI Service ID']) {
      details += `\n| UNI Service | ${characteristics['UNI Service ID']} |`;
    }
    if (service.billingAccount?.name) {
      details += `\n| Billing | ${service.billingAccount.name} |`;
    }

    return details;
  }
}
