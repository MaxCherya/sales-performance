import { logger } from "./logger.js";
import type {
  RcCallLogResponse,
  RcCallRecord,
  RcExtension,
  RcExtensionsResponse,
} from "./types.js";

export interface RingCentralCredentials {
  clientId: string;
  clientSecret: string;
  jwt: string;
  server: string;
}

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

const TOKEN_REFRESH_MARGIN_MS = 5 * 60_000;

/**
 * Per-organization RingCentral client. Each org has its own JWT and its own
 * access-token cache so we don't cross tenants. Tokens never leave memory.
 *
 * Construction is cheap; the actual JWT exchange happens lazily on first call.
 */
export class RcClient {
  private cachedToken: CachedToken | null = null;
  private inflightExchange: Promise<string> | null = null;
  // When RC's auth API rate-limits us (HTTP 429 / CMN-301), we record the
  // earliest time at which it's safe to try again. Auth is in the "Auth" tier
  // (5/min), so further attempts inside that window would simply extend the
  // ban — we MUST back off rather than retry on every browser refresh.
  private backoffUntil = 0;
  private lastError: string | null = null;
  /** Optional callback so the caller can react to token validity changes. */
  public onTokenValidChange?: (valid: boolean) => void;

  constructor(private readonly creds: RingCentralCredentials) {}

  private async exchangeJwt(): Promise<string> {
    const url = `${this.creds.server}/restapi/oauth/token`;
    const basic = Buffer.from(`${this.creds.clientId}:${this.creds.clientSecret}`).toString(
      "base64",
    );
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: this.creds.jwt,
    });

    // 20s timeout on the auth endpoint — RC token exchange normally returns
    // in <1s. Anything longer and we'd rather fail fast and surface a
    // "credentials_rejected" to the user than hang the poller.
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basic}`,
        Accept: "application/json",
      },
      body,
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) {
      const text = await res.text();
      this.onTokenValidChange?.(false);
      // On 429, parse Retry-After (seconds) and refuse further exchanges until
      // that window passes. Default to 60s if the header is missing.
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get("Retry-After") ?? "60", 10);
        const waitMs = (Number.isFinite(retryAfter) ? retryAfter : 60) * 1000;
        this.backoffUntil = Date.now() + waitMs;
        this.lastError = `RC auth rate-limited (429); backing off for ${Math.ceil(waitMs / 1000)}s`;
      } else {
        this.lastError = `JWT exchange failed: HTTP ${res.status}`;
      }
      throw new Error(`JWT exchange failed: HTTP ${res.status} — ${text.slice(0, 300)}`);
    }

    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.cachedToken = {
      accessToken: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    this.backoffUntil = 0;
    this.lastError = null;
    this.onTokenValidChange?.(true);
    return data.access_token;
  }

  async getAccessToken(): Promise<string> {
    if (
      this.cachedToken &&
      this.cachedToken.expiresAt > Date.now() + TOKEN_REFRESH_MARGIN_MS
    ) {
      return this.cachedToken.accessToken;
    }
    // Honor the auth-API backoff: fail fast rather than hitting the token
    // endpoint and extending the rate-limit window.
    if (this.backoffUntil > Date.now()) {
      const secs = Math.ceil((this.backoffUntil - Date.now()) / 1000);
      throw new Error(`RC auth backoff active — retry in ${secs}s`);
    }
    if (this.inflightExchange) return this.inflightExchange;
    this.inflightExchange = this.exchangeJwt().finally(() => {
      this.inflightExchange = null;
    });
    return this.inflightExchange;
  }

  private async rcFetch(
    path: string,
    options: { accept?: string; allow404?: boolean; timeoutMs?: number } = {},
    attempt = 1,
  ): Promise<Response> {
    const token = await this.getAccessToken();
    const url = path.startsWith("http") ? path : `${this.creds.server}${path}`;
    // Default 30s; audio recording fetches override to a longer ceiling. Each
    // attempt gets its own AbortSignal so the timeout resets on 429/401 retry
    // rather than counting cumulative time across retries.
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: options.accept ?? "application/json",
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
    });

    if (res.status === 429 && attempt <= 3) {
      const retryAfter = parseInt(res.headers.get("Retry-After") ?? "30", 10);
      const waitMs = (Number.isFinite(retryAfter) ? retryAfter : 30) * 1000;
      logger.warn({ waitMs, attempt }, "rc_rate_limited");
      await new Promise((r) => setTimeout(r, waitMs));
      return this.rcFetch(path, options, attempt + 1);
    }

    // 5xx — exponential backoff so a transient RC outage doesn't kill the poll.
    if (res.status >= 500 && res.status < 600 && attempt <= 3) {
      const waitMs = 1000 * 2 ** (attempt - 1); // 1s, 2s, 4s
      logger.warn({ status: res.status, waitMs, attempt }, "rc_5xx_retry");
      await new Promise((r) => setTimeout(r, waitMs));
      return this.rcFetch(path, options, attempt + 1);
    }

    if (res.status === 401 && attempt === 1) {
      this.cachedToken = null;
      return this.rcFetch(path, options, attempt + 1);
    }

    if (res.status === 404 && options.allow404) {
      return res; // caller wants to handle 404 explicitly
    }

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`RC ${res.status} for ${path}: ${text.slice(0, 300)}`);
    }

    return res;
  }

  async fetchCallLog(opts: {
    dateFrom: Date;
    dateTo: Date;
    maxPages?: number;
  }): Promise<RcCallRecord[]> {
    const params = new URLSearchParams({
      view: "Detailed",
      type: "Voice",
      perPage: "250",
      dateFrom: opts.dateFrom.toISOString(),
      dateTo: opts.dateTo.toISOString(),
    });
    let path: string | null = `/restapi/v1.0/account/~/call-log?${params.toString()}`;

    const records: RcCallRecord[] = [];
    let pageCount = 0;
    const maxPages = opts.maxPages ?? 20;

    while (path && pageCount < maxPages) {
      const res = await this.rcFetch(path);
      const data = (await res.json()) as RcCallLogResponse;
      records.push(...data.records);
      pageCount += 1;
      path = data.navigation?.nextPage?.uri ?? null;
    }
    return records;
  }

  /**
   * Authenticated raw fetch with custom Accept header — used by the recording
   * proxy (binary audio) and the AI notes endpoint (which may return JSON or
   * 404). Same retry/auth semantics as internal RC calls.
   */
  async authenticatedFetch(
    path: string,
    options: { accept?: string; allow404?: boolean; timeoutMs?: number } = {},
  ): Promise<Response> {
    return this.rcFetch(path, options);
  }

  async fetchUserExtensions(): Promise<RcExtension[]> {
    const params = new URLSearchParams({ perPage: "1000", type: "User" });
    let path: string | null = `/restapi/v1.0/account/~/extension?${params.toString()}`;

    const records: RcExtension[] = [];
    while (path) {
      const res = await this.rcFetch(path);
      const data = (await res.json()) as RcExtensionsResponse;
      records.push(...data.records);
      path = data.navigation?.nextPage?.uri ?? null;
    }
    return records;
  }
}
