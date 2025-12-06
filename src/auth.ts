export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface AuthConfig {
  clientId: string;
  clientSecret: string;
  environment: 'test' | 'production';
}

const AUTH_ENDPOINTS = {
  test: 'https://api-test.lumen.com/oauth/v2/token',
  production: 'https://api.lumen.com/oauth/v2/token',
} as const;

export class LumenAuth {
  private config: AuthConfig;
  private cachedToken: string | null = null;
  private tokenExpiry: number = 0;

  constructor(config: AuthConfig) {
    this.config = config;
  }

  async getAccessToken(): Promise<string> {
    if (this.cachedToken && Date.now() < this.tokenExpiry - 60000) {
      return this.cachedToken;
    }

    const endpoint = AUTH_ENDPOINTS[this.config.environment];
    const credentials = Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`
    ).toString('base64');

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${credentials}`,
      },
      body: 'grant_type=client_credentials',
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Authentication failed: ${response.status} - ${error}`);
    }

    const data = (await response.json()) as TokenResponse;
    this.cachedToken = data.access_token;
    this.tokenExpiry = Date.now() + data.expires_in * 1000;

    return this.cachedToken;
  }

  clearCache(): void {
    this.cachedToken = null;
    this.tokenExpiry = 0;
  }
}
