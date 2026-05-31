export const BEEHIIV_API_BASE = 'https://api.beehiiv.com/v2';

export interface BeehiivClientConfig {
  apiKey: string;
  publicationId?: string;
  fetchImpl?: typeof fetch;
}

export interface BeehiivRequestOptions {
  method: string;
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface BeehiivResponse {
  status: number;
  ok: boolean;
  data: unknown;
}

export class BeehiivClient {
  readonly apiKey: string;
  readonly publicationId?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: BeehiivClientConfig) {
    if (!config.apiKey?.trim()) {
      throw new Error('BEEHIIV_API_KEY is required');
    }
    this.apiKey = config.apiKey.trim();
    this.publicationId = config.publicationId?.trim() || undefined;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  resolvePath(pathTemplate: string, args: Record<string, unknown>): string {
    return pathTemplate.replace(/\{([^}]+)\}/g, (_match, key: string) => {
      const value = args[key] ?? (key === 'publicationId' ? this.publicationId : undefined);
      if (value === undefined || value === null || value === '') {
        throw new Error(`Missing required path parameter: ${key}`);
      }
      return encodeURIComponent(String(value));
    });
  }

  buildQuery(query?: Record<string, unknown>): string {
    if (!query) return '';
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) {
        for (const item of value) params.append(key, String(item));
      } else {
        params.set(key, String(value));
      }
    }
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  async request(options: BeehiivRequestOptions): Promise<BeehiivResponse> {
    const url = `${BEEHIIV_API_BASE}${options.path}${this.buildQuery(options.query)}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: 'application/json',
    };

    const init: RequestInit = { method: options.method.toUpperCase(), headers };
    if (options.body !== undefined && options.method.toUpperCase() !== 'GET') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }

    const response = await this.fetchImpl(url, init);
    const text = await response.text();
    let data: unknown = text;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    } else {
      data = null;
    }

    return { status: response.status, ok: response.ok, data };
  }
}

export function createBeehiivClientFromEnv(env: NodeJS.ProcessEnv = process.env): BeehiivClient {
  return new BeehiivClient({
    apiKey: env.BEEHIIV_API_KEY ?? '',
    publicationId: env.BEEHIIV_PUBLICATION_ID,
  });
}
