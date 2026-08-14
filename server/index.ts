import path from "node:path";
import { randomUUID } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import compression from "compression";
import { pinoHttp } from "pino-http";
import { ZodError } from "zod";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth.js";
import { audit, auditFromReq } from "./audit.js";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { helmetMiddleware, readLimiter, writeLimiter, authLimiter } from "./security.js";
import { statsQuerySchema, groupDocSchema } from "./validation.js";
import { getHealth, getStats, warmCacheFromDb } from "./cache.js";
import {
  computeCustomRange,
  ensureFresh,
  startAllSchedulers,
  startScheduler,
  stopScheduler,
} from "./poller.js";
import { RcClient } from "./ringcentral.js";
import { encryptJson } from "./crypto.js";
import { prisma } from "./db.js";
import { integrationConnectSchema } from "./validation.js";
import { bootstrap } from "./bootstrap.js";
import { loadGroups, saveGroups } from "./groups.js";
import { resolveWebDir } from "./paths.js";
import { authTenantMiddleware, requireOrg } from "./tenant.js";
import { tvRouter } from "./routes/tv.js";
import { callsRouter } from "./routes/calls.js";
import { teamRouter } from "./routes/team.js";
import { orgRouter } from "./routes/org.js";
import { microsoftRouter } from "./routes/microsoft.js";
import { repMappingRouter } from "./routes/repMapping.js";
import { coverageRouter } from "./routes/coverage.js";
import { meetingsRouter } from "./routes/meetings.js";
import { kpisRouter } from "./routes/kpis.js";
import { startAllMicrosoftSchedulers } from "./integrations/microsoft/poller.js";

const app = express();

if (env.TRUST_PROXY) {
  app.set("trust proxy", 1);
}
app.disable("x-powered-by");

app.use((req, _res, next) => {
  (req as Request & { id: string }).id =
    (req.headers["x-request-id"] as string | undefined) ?? randomUUID();
  next();
});

app.use(
  pinoHttp({
    logger,
    genReqId: (req) => (req as Request & { id?: string }).id ?? randomUUID(),
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  }),
);

app.use(helmetMiddleware);

// gzip everything by default. Vite's hashed bundles are highly compressible
// (the 1.18 MB JS chunk drops to ~350 KB gzipped). Cheap CPU for a big TTFB
// win on first paint.
app.use(compression());

if (env.NODE_ENV === "production" && env.TRUST_PROXY) {
  app.use((req, res, next) => {
    if (req.secure || req.header("x-forwarded-proto") === "https") return next();
    res.redirect(308, `https://${req.headers.host}${req.url}`);
  });
}

// ─── auth routes (must be mounted BEFORE express.json — better-auth handles
// its own body parsing) ────────────────────────────────────────────────────
app.all("/api/auth/*", authLimiter, toNodeHandler(auth.handler));

app.use(express.json({ limit: "64kb" }));
app.use(authTenantMiddleware);

// ─── public routes ───────────────────────────────────────────────────────────
// Liveness — "is this process responding?" Used by container orchestrators to
// decide whether to restart the pod. No DB call, no rate-limit (LBs may probe
// dozens of times/min from one source IP).
app.get("/api/health/live", (_req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

// Readiness — "should traffic be routed to me?" Probes Postgres so a pod with
// a broken DB connection gets pulled out of rotation. 1s timeout so a slow DB
// returns 503 fast rather than queueing health checks.
app.get("/api/health/ready", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ready" });
  } catch (err) {
    logger.warn({ err }, "readiness_probe_failed");
    res.status(503).json({ status: "not_ready", reason: "database_unreachable" });
  }
});

// Legacy + per-org dashboard health (cache age, token validity). Kept for the
// UI's connection-status indicator; load balancers should use /live or /ready
// above. Not rate-limited so the LB probe path is consistent.
app.get("/api/health", (req, res) => {
  res.json(getHealth(req.orgId ?? null));
});

// ─── tenant-scoped routes ────────────────────────────────────────────────────
app.get("/api/me", readLimiter, async (req, res, next) => {
  if (!req.userId) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  try {
    let currency = "USD";
    if (req.orgId) {
      const org = await prisma.organization.findUnique({
        where: { id: req.orgId },
        select: { currency: true },
      });
      if (org?.currency) currency = org.currency;
    }
    res.json({
      userId: req.userId,
      email: req.userEmail,
      orgId: req.orgId ?? null,
      role: req.userRole ?? null,
      currency,
    });
  } catch (err) {
    next(err);
  }
});

app.get("/api/groups", readLimiter, requireOrg, async (req, res, next) => {
  try {
    res.json(await loadGroups(req.orgId!));
  } catch (err) {
    next(err);
  }
});

app.put("/api/groups", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    const parsed = groupDocSchema.parse(req.body);
    const doc = await saveGroups(req.orgId!, parsed);
    await auditFromReq(req, {
      action: "groups.updated",
      targetType: "organization_groups",
      targetId: req.orgId,
      metadata: { groupCount: doc.groups.length },
    });
    res.json(doc);
  } catch (err) {
    next(err);
  }
});

// ─── integrations ────────────────────────────────────────────────────────────
app.get("/api/integrations", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const rows = await prisma.integration.findMany({
      where: { organizationId: req.orgId! },
      select: {
        id: true,
        provider: true,
        status: true,
        lastSyncedAt: true,
        lastError: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "asc" },
    });
    res.json({ integrations: rows });
  } catch (err) {
    next(err);
  }
});

app.put(
  "/api/integrations/ringcentral",
  writeLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      const role = req.userRole;
      if (role !== "owner" && role !== "admin") {
        res.status(403).json({ error: "forbidden", required: ["owner", "admin"] });
        return;
      }

      const creds = integrationConnectSchema.parse(req.body);

      // Test the credentials BEFORE persisting — refusing bad creds is much
      // better UX than silently storing them and erroring on first poll.
      const probe = new RcClient({
        clientId: creds.clientId,
        clientSecret: creds.clientSecret,
        jwt: creds.jwt,
        server: creds.server,
      });
      try {
        await probe.getAccessToken();
      } catch (err) {
        res.status(400).json({
          error: "credentials_rejected",
          detail: err instanceof Error ? err.message : String(err),
        });
        return;
      }

      const encrypted = new Uint8Array(encryptJson(creds));
      const existing = await prisma.integration.findUnique({
        where: {
          organizationId_provider: {
            organizationId: req.orgId!,
            provider: "RINGCENTRAL",
          },
        },
      });

      const upserted = await prisma.integration.upsert({
        where: {
          organizationId_provider: {
            organizationId: req.orgId!,
            provider: "RINGCENTRAL",
          },
        },
        create: {
          organizationId: req.orgId!,
          provider: "RINGCENTRAL",
          status: "CONNECTED",
          encryptedCredentials: encrypted,
          metadata: { connectedAt: new Date().toISOString() },
        },
        update: {
          status: "CONNECTED",
          encryptedCredentials: encrypted,
          lastError: null,
        },
      });

      // (Re)start the scheduler with the new creds.
      startScheduler(req.orgId!).catch((err) =>
        logger.error({ err, orgId: req.orgId }, "scheduler_restart_failed"),
      );

      await auditFromReq(req, {
        action: existing ? "integration.updated" : "integration.connected",
        targetType: "integration",
        targetId: upserted.id,
        metadata: { provider: "RINGCENTRAL" },
      });

      res.json({
        id: upserted.id,
        provider: upserted.provider,
        status: upserted.status,
      });
    } catch (err) {
      next(err);
    }
  },
);

app.delete(
  "/api/integrations/ringcentral",
  writeLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      const role = req.userRole;
      if (role !== "owner" && role !== "admin") {
        res.status(403).json({ error: "forbidden", required: ["owner", "admin"] });
        return;
      }

      const integration = await prisma.integration.findUnique({
        where: {
          organizationId_provider: {
            organizationId: req.orgId!,
            provider: "RINGCENTRAL",
          },
        },
      });
      if (!integration) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      await prisma.integration.update({
        where: { id: integration.id },
        data: { status: "DISCONNECTED" },
      });
      stopScheduler(req.orgId!);

      await auditFromReq(req, {
        action: "integration.disconnected",
        targetType: "integration",
        targetId: integration.id,
        metadata: { provider: "RINGCENTRAL" },
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

// ─── TV (mix of public + tenant) ─────────────────────────────────────────────
app.use("/api/tv", tvRouter);

// ─── calls (auth + tenant) ───────────────────────────────────────────────────
app.use("/api/calls", callsRouter);

// ─── team management (auth + tenant) ─────────────────────────────────────────
app.use("/api/team", teamRouter);

// ─── org settings (auth + tenant) ────────────────────────────────────────────
app.use("/api/org", orgRouter);

// ─── microsoft 365 + dynamics integration ────────────────────────────────────
app.use("/api/integrations/microsoft", microsoftRouter);
app.use("/api/rep-mapping", repMappingRouter);
app.use("/api/coverage", coverageRouter);
app.use("/api/meetings", meetingsRouter);
app.use("/api/kpis", kpisRouter);

app.get("/api/stats", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const { range, start, end } = statsQuerySchema.parse(req.query);
    const orgId = req.orgId!;

    // Custom range: bypass the cache and compute fresh from RC. Bigger window
    // = slower request, but custom is interactive only (no background poll),
    // so we accept the latency. Enrichment is done inside computeCustomRange.
    if (range === "custom") {
      const stats = await computeCustomRange(
        orgId,
        new Date(start!),
        new Date(end!),
      );
      if (!stats) {
        res.status(503).json({ error: "warming_up", range });
        return;
      }
      res.json({ ...stats, cacheAgeMs: 0, stale: false });
      return;
    }

    await ensureFresh(orgId, range as never);
    const cached = getStats(orgId, range as never);
    if (!cached) {
      res.status(503).json({ error: "warming_up", range });
      return;
    }
    // Data is already enriched at poll time (see poller.ts:fetchAndCacheRange).
    // No per-request enrichment — that used to fire ~12 prisma queries on
    // every dashboard refetch and was the dominant DB cost.
    const ageMs = Date.now() - cached.updatedAt;
    const isLive = range === "today" || range === "week";
    const staleAfterMs = isLive ? 3 * 60_000 : 20 * 60_000;
    res.json({
      ...cached.data,
      cacheAgeMs: ageMs,
      stale: ageMs > staleAfterMs,
    });
  } catch (err) {
    next(err);
  }
});

// ─── static frontend ─────────────────────────────────────────────────────────
const webDist = resolveWebDir();
// Hashed bundles under /assets — content-addressed filenames mean they can
// (and should) be cached forever. Safe instant rollouts: new deploy = new
// hashes = new files; clients keep the old ones cached without conflict.
app.use(
  "/assets",
  express.static(path.join(webDist, "assets"), {
    index: false,
    immutable: true,
    maxAge: "365d",
  }),
);
// Everything else (favicon, root-level static files) — short cache, no immutable.
app.use(
  express.static(webDist, {
    index: false,
    maxAge: "1h",
    setHeaders: (res, filePath) => {
      // index.html and the SPA shell must NOT be cached, or rolling out a new
      // build means clients keep loading the old shell that references stale
      // asset filenames.
      if (filePath.endsWith("index.html")) {
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  }),
);
app.get("*", (_req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(path.join(webDist, "index.html"));
});

// ─── error handler ───────────────────────────────────────────────────────────
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "validation_failed",
      issues: err.issues.map((i) => ({ path: i.path, message: i.message })),
    });
    return;
  }
  const reqId = (req as Request & { id?: string }).id;
  logger.error({ err, reqId }, "request_failed");
  res.status(500).json({ error: "internal_error", requestId: reqId });
});

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, "server_started");
  bootstrap()
    .then(async ({ defaultOrgId }) => {
      logger.info({ defaultOrgId }, "bootstrap_complete");
      // Warm the in-memory stats cache from disk BEFORE schedulers start so
      // the dashboard renders last-known data immediately, even if RC is
      // rate-limiting our first JWT exchange.
      await warmCacheFromDb();
      await startAllSchedulers();
      await startAllMicrosoftSchedulers();
    })
    .catch((err) => logger.error({ err }, "bootstrap_failed"));
});

const shutdown = (signal: string) => {
  logger.info({ signal }, "shutdown_initiated");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

// silence unused-import lint while audit is wired into more places in Phase 3
void audit;
