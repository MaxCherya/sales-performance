import helmet from "helmet";
import rateLimit, { type Options as RateLimitOptions } from "express-rate-limit";
import type { RequestHandler } from "express";

/**
 * Helmet baseline. CSP is intentionally conservative; tighten further once
 * the auth UI lands and we know which third-party origins (Stripe, etc.) are needed.
 */
export const helmetMiddleware: RequestHandler = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'"],
      // Tailwind v4 uses inline <style> for dev HMR; allow inline only for styles.
      "style-src": ["'self'", "'unsafe-inline'"],
      "img-src": ["'self'", "data:", "blob:"],
      "font-src": ["'self'", "data:"],
      "connect-src": ["'self'"],
      "frame-ancestors": ["'none'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
      "form-action": ["'self'"],
      "upgrade-insecure-requests": [],
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "same-origin" },
  referrerPolicy: { policy: "no-referrer" },
  hsts: {
    maxAge: 63072000, // 2y
    includeSubDomains: true,
    preload: true,
  },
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
