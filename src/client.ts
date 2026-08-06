export const BEEHIIV_API_BASE = "https://api.beehiiv.com/v2";

export interface BeehiivClientConfig {
  apiKey: string;
  publicationId?: string;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  sleepImpl?: (ms: number) => Promise<void>;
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

const DEFAULT_MAX_RETRIES = 3;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shouldRetry(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function retryDelayMs(
  attempt: number,
  retryAfterHeader: string | null,
): number {
  if (retryAfterHeader) {
    const asSeconds = Number(retryAfterHeader);
    if (Number.isFinite(asSeconds) && asSeconds >= 0) {
      return Math.min(asSeconds * 1000, 30_000);
    }
    const asDate = Date.parse(retryAfterHeader);
    if (!Number.isNaN(asDate)) {
      return Math.min(Math.max(asDate - Date.now(), 0), 30_000);
    }
  }
  // attempt is 1-based for the failed try; backoff 250, 500, 1000...
  return Math.min(250 * 2 ** (attempt - 1), 8_000);
}

export class BeehiivClient {
  readonly apiKey: string;
  readonly publicationId?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly maxRetries: number;
  private readonly sleepImpl: (ms: number) => Promise<void>;

  constructor(config: BeehiivClientConfig) {
    if (!config.apiKey?.trim()) {
      throw new Error("BEEHIIV_API_KEY is required");
    }
    this.apiKey = config.apiKey.trim();
    this.publicationId = config.publicationId?.trim() || undefined;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.sleepImpl = config.sleepImpl ?? defaultSleep;
  }

  resolvePath(pathTemplate: string, args: Record<string, unknown>): string {
    return pathTemplate.replace(/\{([^}]+)\}/g, (_match, key: string) => {
      const value =
        args[key] ?? (key === "publicationId" ? this.publicationId : undefined);
      if (value === undefined || value === null || value === "") {
        throw new Error(`Missing required path parameter: ${key}`);
      }
      return encodeURIComponent(String(value));
    });
  }

  buildQuery(query?: Record<string, unknown>): string {
    if (!query) return "";
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) continue;
      if (key === "Authorization" || key === "authorization") continue;
      if (Array.isArray(value)) {
        for (const item of value) params.append(key, String(item));
      } else {
        params.set(key, String(value));
      }
    }
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }

  private async parseResponse(response: Response): Promise<BeehiivResponse> {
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

  async request(options: BeehiivRequestOptions): Promise<BeehiivResponse> {
    const url = `${BEEHIIV_API_BASE}${options.path}${this.buildQuery(options.query)}`;
    const method = options.method.toUpperCase();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };

    const init: RequestInit = { method, headers };
    if (options.body !== undefined && method !== "GET") {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }

    let last: BeehiivResponse | undefined;
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      const response = await this.fetchImpl(url, init);
      last = await this.parseResponse(response);
      if (!shouldRetry(last.status) || attempt === this.maxRetries) {
        return last;
      }
      await this.sleepImpl(
        retryDelayMs(attempt, response.headers.get("retry-after")),
      );
    }

    return last!;
  }
}

export function createBeehiivClientFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): BeehiivClient {
  return new BeehiivClient({
    apiKey: env.BEEHIIV_API_KEY ?? "",
    publicationId: env.BEEHIIV_PUBLICATION_ID,
  });
}
