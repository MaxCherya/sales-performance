# Security baseline

This document tracks the security posture of the dashboard as we evolve from a
single-tenant localhost app into a multi-tenant SaaS. It is the authoritative
checklist for code reviews and deployments.

## Threat model summary

- **Assets**: customer call data, integration credentials (RingCentral tokens),
  user credentials and sessions, billing data (Phase 4).
- **Adversaries**: opportunistic attackers (credential stuffing, scraping),
  cross-tenant attackers (privilege escalation between organizations),
  insiders with deploy access.
- **Out of scope** for now: nation-state, supply-chain compromise of npm
  registry, side-channel attacks. Revisit at SOC2 readiness.

## What's enforced today (Phase 0)

| Control | Mechanism |
|---|---|
| Security headers | `helmet` (CSP, HSTS preload, X-Frame, etc.) |
| Strict CSP | `default-src 'self'`, `frame-ancestors 'none'` |
| Rate limiting | `express-rate-limit` per route group |
| Input validation | `zod` schemas on every API route |
| Output | React handles encoding; no `dangerouslySetInnerHTML` in code |
| Secrets at rest | env vars only (Phase 0); env file is `.gitignore`d |
| Secret leak prevention | `pino` redaction list scrubs auth headers, tokens, JWTs |
| Request tracing | UUID per request, logged for correlation |
| TLS | `TRUST_PROXY=true` + redirect-to-HTTPS when in production |
| Dependency hygiene | `npm audit` clean at install time |
| Body size limit | 64 KB JSON (DoS protection) |
| `x-powered-by` | Disabled |

## Coming soon

| Phase | Adds |
|---|---|
| 1 | AES-256-GCM column encryption for per-tenant integration tokens; Postgres TLS-only connection |
| 2 | Argon2id password hashing (better-auth default), session cookies (`httpOnly`, `Secure`, `SameSite=Lax`), CSRF protection, MFA, Postgres Row-Level Security on every tenant table |
| 3 | OAuth 3-legged flow for RingCentral (replaces JWT bearer where possible), webhook signature verification, replay protection |
| 4 | Stripe webhook signature verification, GDPR data-export and delete endpoints, immutable audit log |

## Phase 2 followups (defense-in-depth backlog)

- **Postgres Row-Level Security on tenant tables.** App-level isolation via the
  `authTenantMiddleware` is enforced today, but RLS is the belt to that
  suspenders. Plan: enable `FORCE ROW LEVEL SECURITY` on `integration`,
  `organization_groups`, `audit_log` and add policies keyed off
  `current_setting('app.current_org_id', true)`. A Prisma client extension
  wraps each request's queries in a `$transaction` that calls
  `set_config('app.current_org_id', ..., TRUE)` first. Reason this is a
  followup: the app-level checks are sufficient for the current threat model
  (no insider DB access, no shared DB user); RLS ships in the next hardening
  pass.
- **Email verification + password reset flows.** better-auth supports both;
  needs SMTP wiring (Resend / Postmark / SES). Required before public launch.
- **MFA / passkeys.** Plugin available in better-auth; ship before enterprise.
- **Audit log instrumentation coverage.** Today: `groups.updated` is logged.
  Add: `auth.login`, `auth.logout`, `auth.signup`, `member.invited`,
  `member.role_changed`, `integration.connected`, `integration.disconnected`.

## Known accepted risks (revisit before enterprise sales / SOC2)

- **Secrets stored as env vars, not in a managed key vault.** Accepted for MVP.
  Tradeoff: no automatic rotation, no secret-access audit trail. Deployment
  environment (Azure App Service application settings) is the trust boundary.
  Followup: migrate to Azure Key Vault + Managed Identity before SOC2.
- **No WAF in front of the app yet.** Accepted for MVP. Followup: enable Azure
  Front Door WAF rules (OWASP CRS) before public marketing launch.
- **No SIEM / centralized log aggregation.** Logs go to stdout / App Service
  log stream. Followup: Application Insights or Datadog before SOC2.

## Operational rules

- **Never log secrets.** The pino redaction list in `server/logger.ts` is the
  enforcement mechanism. When adding a new secret type, update the redaction
  paths in the same PR.
- **Never log plaintext PII (full phone numbers, full email).** Hash or mask if
  needed for correlation.
- **All API routes must have a zod schema** in `server/validation.ts`. New
  routes without one fail review.
- **All state-changing routes must use `writeLimiter`.** Auth routes use
  `authLimiter` (Phase 2+).
- **No raw SQL** outside of `server/db/policies/` (RLS policies — Phase 2).
  Everything else goes through Prisma's query builder.

## Reporting a vulnerability

Internal: ping the dev team. External (post-launch): publish a `security.txt`
with a contact address and a 90-day disclosure window.
