import { logger } from "../../logger.js";

export interface MicrosoftCredentials {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  dynamicsUrl: string;
}

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

const TOKEN_REFRESH_MARGIN_MS = 5 * 60_000;

/**
 * Per-organization Microsoft Entra client-credentials client. Manages two
 * separate access tokens — one for Microsoft Graph, one for the org's
 * Dynamics 365 environment — since each resource URI mints its own token.
 *
 * Tokens stay in memory; the only persisted artefact is the encrypted
 * credentials in the Integration row.
 */
export class MicrosoftClient {
  private graphToken: CachedToken | null = null;
  private dynamicsToken: CachedToken | null = null;
  private inflight = new Map<string, Promise<string>>();
  public onTokenValidChange?: (resource: "graph" | "dynamics", valid: boolean) => void;

  constructor(private readonly creds: MicrosoftCredentials) {}

  get tenantId(): string {
    return this.creds.tenantId;
  }

  get dynamicsBaseUrl(): string {
    return this.creds.dynamicsUrl.replace(/\/+$/, "");
  }

  private get tokenEndpoint(): string {
    return `https://login.microsoftonline.com/${encodeURIComponent(this.creds.tenantId)}/oauth2/v2.0/token`;
  }

  /**
   * Exchange client_credentials for an access token scoped to the given
   * resource. Graph uses `https://graph.microsoft.com/.default`; Dynamics
   * uses the environment URL itself (e.g. `https://orgname.crm11.dynamics.com/.default`).
   */
  private async exchange(resource: "graph" | "dynamics"): Promise<string> {
    const scope =
      resource === "graph"
        ? "https://graph.microsoft.com/.default"
        : `${this.dynamicsBaseUrl}/.default`;

    const body = new URLSearchParams({
      client_id: this.creds.clientId,
      client_secret: this.creds.clientSecret,
      scope,
      grant_type: "client_credentials",
    });

    // 20s on Entra token exchange — typically <500ms; anything longer means
    // we'd rather fail fast and let the next sync tick try again than block
    // the entire poller waiting for a stuck connection.
    const res = await fetch(this.tokenEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body,
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) {
      const text = await res.text();
      this.onTokenValidChange?.(resource, false);
      throw new Error(
        `Microsoft ${resource} token exchange failed: HTTP ${res.status} — ${text.slice(0, 400)}`,
      );
    }

    const data = (await res.json()) as { access_token: string; expires_in: number };
    const cached: CachedToken = {
      accessToken: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    if (resource === "graph") this.graphToken = cached;
    else this.dynamicsToken = cached;
    this.onTokenValidChange?.(resource, true);
    return data.access_token;
  }

  async getAccessToken(resource: "graph" | "dynamics"): Promise<string> {
    const cached = resource === "graph" ? this.graphToken : this.dynamicsToken;
    if (cached && cached.expiresAt > Date.now() + TOKEN_REFRESH_MARGIN_MS) {
      return cached.accessToken;
    }
    const existing = this.inflight.get(resource);
    if (existing) return existing;
    const p = this.exchange(resource).finally(() => {
      this.inflight.delete(resource);
    });
    this.inflight.set(resource, p);
    return p;
  }

  invalidate(resource: "graph" | "dynamics"): void {
    if (resource === "graph") this.graphToken = null;
    else this.dynamicsToken = null;
  }

  /**
   * Authenticated fetch against either resource. Handles 401 once (forces
   * re-exchange) and 429 with Retry-After backoff up to 3 attempts.
   */
  async fetch(
    resource: "graph" | "dynamics",
    url: string,
    init: RequestInit = {},
    attempt = 1,
  ): Promise<Response> {
    const token = await this.getAccessToken(resource);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    if (!headers.has("Accept")) headers.set("Accept", "application/json");

    // 30s per attempt. Graph + Dynamics list endpoints with $top=5000 can take
    // tens of seconds on large tenants; this gives them breathing room while
    // still bounding hung sockets. Each retry resets the budget. Caller can
    // override via `init.signal` if it needs a different limit.
    const signal = init.signal ?? AbortSignal.timeout(30_000);
    const res = await fetch(url, { ...init, headers, signal });

    if (res.status === 401 && attempt === 1) {
      this.invalidate(resource);
      return this.fetch(resource, url, init, attempt + 1);
    }

    if (res.status === 429 && attempt <= 3) {
      const retryAfter = parseInt(res.headers.get("Retry-After") ?? "10", 10);
      const waitMs = (Number.isFinite(retryAfter) ? retryAfter : 10) * 1000;
      logger.warn({ resource, waitMs, attempt }, "microsoft_rate_limited");
      await new Promise((r) => setTimeout(r, waitMs));
      return this.fetch(resource, url, init, attempt + 1);
    }

    // 5xx backoff. Graph and Dynamics throw 503 during regional maintenance;
    // exponential delay so we don't pile retries while the service recovers.
    if (res.status >= 500 && res.status < 600 && attempt <= 3) {
      const waitMs = 1000 * 2 ** (attempt - 1); // 1s, 2s, 4s
      logger.warn({ resource, status: res.status, waitMs, attempt }, "microsoft_5xx_retry");
      await new Promise((r) => setTimeout(r, waitMs));
      return this.fetch(resource, url, init, attempt + 1);
    }

    return res;
  }
}
