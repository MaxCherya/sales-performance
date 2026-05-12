import helmet from "helmet";
import rateLimit, { type Options as RateLimitOptions } from "express-rate-limit";
import type { RequestHandler } from "express";
import { env } from "./env.js";

const isProd = env.NODE_ENV === "production";

// In dev mode (incl. plain-HTTP LAN testing) we must NOT emit
// `upgrade-insecure-requests` or HSTS — both force the browser to switch
// subresource fetches (and future visits) to HTTPS, which a plain-HTTP server
// can't satisfy, producing ERR_SSL_PROTOCOL_ERROR and a black page.
const cspDirectives: Record<string, string[] | null> = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'", "data:"],
  "connect-src": ["'self'"],
  "frame-ancestors": ["'none'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  // In dev, explicitly null-out helmet's default to keep plain-HTTP LAN
  // testing working (the default directive forces subresource HTTPS).
  "upgrade-insecure-requests": isProd ? [] : null,
};

export const helmetMiddleware: RequestHandler = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: cspDirectives,
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "same-origin" },
  referrerPolicy: { policy: "no-referrer" },
  hsts: isProd
    ? { maxAge: 63072000, includeSubDomains: true, preload: true }
    : false,
});

function makeLimiter(opts: Partial<RateLimitOptions>): RequestHandler {
  return rateLimit({
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    validate: { trustProxy: false },
    ...opts,
  });
}

/** Generous limit for read-heavy dashboard polling (browser polls every ~5s when live). */
export const readLimiter = makeLimiter({
  windowMs: 60_000,
  limit: 240,
  message: { error: "Too many requests" },
});

/** Stricter limit for state-changing endpoints. */
export const writeLimiter = makeLimiter({
  windowMs: 60_000,
  limit: 30,
  message: { error: "Too many writes" },
});

/** Very strict limit for auth-adjacent endpoints (login, signup, password reset). */
export const authLimiter = makeLimiter({
  windowMs: 15 * 60_000,
  limit: 20,
  message: { error: "Too many auth attempts, try again later" },
  skipSuccessfulRequests: true,
});
