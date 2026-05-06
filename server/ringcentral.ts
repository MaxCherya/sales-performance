import { env } from "./env.js";
import { setTokenValid } from "./cache.js";
import type {
  RcCallLogResponse,
  RcCallRecord,
  RcExtension,
  RcExtensionsResponse,
} from "./types.js";

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;
let inflightTokenExchange: Promise<string> | null = null;

const TOKEN_REFRESH_MARGIN_MS = 5 * 60_000;

async function exchangeJwt(): Promise<string> {
  const url = `${env.RC_SERVER}/restapi/oauth/token`;
  const basic = Buffer.from(`${env.RC_CLIENT_ID}:${env.RC_CLIENT_SECRET}`).toString("base64");
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: env.RC_JWT,
  });

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basic}`,
      Accept: "application/json",
    },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    setTokenValid(false);
    throw new Error(`JWT exchange failed: HTTP ${res.status} — ${text.slice(0, 300)}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  setTokenValid(true);
  return data.access_token;
}

export async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + TOKEN_REFRESH_MARGIN_MS) {
    return cachedToken.accessToken;
  }
  if (inflightTokenExchange) return inflightTokenExchange;
  inflightTokenExchange = exchangeJwt().finally(() => {
    inflightTokenExchange = null;
  });
  return inflightTokenExchange;
}

async function rcFetch(path: string, attempt = 1): Promise<Response> {
  const token = await getAccessToken();
  const url = path.startsWith("http") ? path : `${env.RC_SERVER}${path}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  if (res.status === 429 && attempt <= 3) {
    const retryAfter = parseInt(res.headers.get("Retry-After") ?? "30", 10);
    const waitMs = (Number.isFinite(retryAfter) ? retryAfter : 30) * 1000;
    console.warn(`[rc] 429 received, sleeping ${waitMs}ms before retry (attempt ${attempt})`);
    await new Promise((r) => setTimeout(r, waitMs));
    return rcFetch(path, attempt + 1);
  }

  if (res.status === 401 && attempt === 1) {
    cachedToken = null;
    return rcFetch(path, attempt + 1);
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`RC ${res.status} for ${path}: ${text.slice(0, 300)}`);
  }

  return res;
}

export async function fetchCallLog(opts: {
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
    const res = await rcFetch(path);
    const data = (await res.json()) as RcCallLogResponse;
    records.push(...data.records);
    pageCount += 1;
    path = data.navigation?.nextPage?.uri ?? null;
  }

  return records;
}

export async function fetchUserExtensions(): Promise<RcExtension[]> {
  const params = new URLSearchParams({ perPage: "1000", type: "User" });
  let path: string | null = `/restapi/v1.0/account/~/extension?${params.toString()}`;

  const records: RcExtension[] = [];
  while (path) {
    const res = await rcFetch(path);
    const data = (await res.json()) as RcExtensionsResponse;
    records.push(...data.records);
    path = data.navigation?.nextPage?.uri ?? null;
  }
  return records;
}
