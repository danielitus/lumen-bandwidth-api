import { LumenAuth, AuthConfig } from './auth';

export interface ClientConfig extends AuthConfig {
  baseUrl?: string;
  customerNumber: string;
}

const API_BASE_URLS = {
  test: 'https://api-test.lumen.com',
  production: 'https://api.lumen.com',
} as const;

// Retry settings for intermittent 403 errors
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

export class LumenClient {
  private auth: LumenAuth;
  private baseUrl: string;
  private customerNumber: string;

  constructor(config: ClientConfig) {
    this.auth = new LumenAuth(config);
    this.baseUrl = config.baseUrl ?? API_BASE_URLS[config.environment];
    this.customerNumber = config.customerNumber;
  }

  async request<T>(
    method: string,
    path: string,
    body?: Record<string, unknown>,
    extraHeaders?: Record<string, string>
  ): Promise<T> {
    const token = await this.auth.getAccessToken();
    const url = `${this.baseUrl}${path}`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-customer-number': this.customerNumber,
      ...extraHeaders,
    };

    const options: RequestInit = {
      method,
      headers,
    };

    if (body && ['POST', 'PUT', 'PATCH'].includes(method)) {
      options.body = JSON.stringify(body);
    }

    // Retry logic for intermittent 403 and 5xx errors
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const response = await fetch(url, options);

      if (response.ok) {
        if (response.status === 204) {
          return {} as T;
        }
        return (await response.json()) as T;
      }

      const errorText = await response.text();

      // Retry on 403 or 5xx errors
      if ([403, 500, 502, 503, 504].includes(response.status) && attempt < MAX_RETRIES - 1) {
        const waitTime = RETRY_DELAY_MS * (attempt + 1);
        console.log(`  Retrying in ${waitTime / 1000}s... (attempt ${attempt + 2}/${MAX_RETRIES})`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        lastError = new Error(`API request failed: ${response.status} - ${errorText}`);
        continue;
      }

      throw new Error(`API request failed: ${response.status} - ${errorText}\n  URL: ${url}\n  Method: ${method}`);
    }

    if (lastError) {
      throw lastError;
    }

    throw new Error('Unexpected error in request');
  }

  async get<T>(path: string, extraHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>('GET', path, undefined, extraHeaders);
  }

  async post<T>(path: string, body: Record<string, unknown>, extraHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>('POST', path, body, extraHeaders);
  }

  async put<T>(path: string, body: Record<string, unknown>, extraHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>('PUT', path, body, extraHeaders);
  }

  async patch<T>(path: string, body: Record<string, unknown>, extraHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>('PATCH', path, body, extraHeaders);
  }

  async delete<T>(path: string, extraHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>('DELETE', path, undefined, extraHeaders);
  }

  getCustomerNumber(): string {
    return this.customerNumber;
  }
}
