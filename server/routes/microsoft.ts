import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { auditFromReq } from "../audit.js";
import { encryptJson } from "../crypto.js";
import { readLimiter, writeLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";
import { logger } from "../logger.js";
import { MicrosoftClient } from "../integrations/microsoft/auth.js";
import { pingDynamics } from "../integrations/microsoft/dynamics.js";
import {
  startMicrosoftScheduler,
  stopMicrosoftScheduler,
  runAllSyncsOnce,
} from "../integrations/microsoft/poller.js";

export const microsoftRouter: Router = Router();

const connectSchema = z.object({
  tenantId: z.string().uuid(),
  clientId: z.string().uuid(),
  clientSecret: z.string().min(8),
  dynamicsUrl: z
    .string()
    .url()
    .refine((u) => u.endsWith(".dynamics.com") || u.includes(".dynamics."), {
      message: "Must be a *.dynamics.com URL",
    }),
});

function ownerOrAdmin(role: string | undefined): boolean {
  return role === "owner" || role === "admin";
}

microsoftRouter.put("/", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (!ownerOrAdmin(req.userRole)) {
      res.status(403).json({ error: "forbidden", required: ["owner", "admin"] });
      return;
    }

    const creds = connectSchema.parse(req.body);
    // Trim trailing slash on the Dynamics URL.
    const normalized = { ...creds, dynamicsUrl: creds.dynamicsUrl.replace(/\/+$/, "") };

    // Probe BOTH tokens + Dynamics WhoAmI before persisting. Bad creds shouldn't
    // be silently stored — much better UX to reject up front.
    const probe = new MicrosoftClient(normalized);
    try {
      await probe.getAccessToken("graph");
    } catch (err) {
      res.status(400).json({
        error: "graph_token_rejected",
        detail: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    try {
      await probe.getAccessToken("dynamics");
      await pingDynamics(probe);
    } catch (err) {
      res.status(400).json({
        error: "dynamics_token_rejected",
        detail: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    const encrypted = new Uint8Array(encryptJson(normalized));
    const existing = await prisma.integration.findUnique({
      where: {
        organizationId_provider: {
          organizationId: req.orgId!,
          provider: "MICROSOFT",
        },
      },
    });

    const upserted = await prisma.integration.upsert({
      where: {
        organizationId_provider: {
          organizationId: req.orgId!,
          provider: "MICROSOFT",
        },
      },
      create: {
        organizationId: req.orgId!,
        provider: "MICROSOFT",
        status: "CONNECTED",
        encryptedCredentials: encrypted,
        metadata: {
          connectedAt: new Date().toISOString(),
          dynamicsUrl: normalized.dynamicsUrl,
        },
      },
      update: {
        status: "CONNECTED",
        encryptedCredentials: encrypted,
        lastError: null,
        metadata: { dynamicsUrl: normalized.dynamicsUrl },
      },
    });

    // Async — start scheduler in the background.
    startMicrosoftScheduler(req.orgId!).catch((err) =>
      logger.error({ err, orgId: req.orgId }, "ms_scheduler_restart_failed"),
    );

    await auditFromReq(req, {
      action: existing ? "integration.updated" : "integration.connected",
      targetType: "integration",
      targetId: upserted.id,
      metadata: { provider: "MICROSOFT" },
    });

    res.json({
      id: upserted.id,
      provider: upserted.provider,
      status: upserted.status,
    });
  } catch (err) {
    next(err);
  }
});

microsoftRouter.delete("/", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (!ownerOrAdmin(req.userRole)) {
      res.status(403).json({ error: "forbidden", required: ["owner", "admin"] });
      return;
    }
    const integration = await prisma.integration.findUnique({
      where: {
        organizationId_provider: {
          organizationId: req.orgId!,
          provider: "MICROSOFT",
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
    stopMicrosoftScheduler(req.orgId!);

    await auditFromReq(req, {
      action: "integration.disconnected",
      targetType: "integration",
      targetId: integration.id,
      metadata: { provider: "MICROSOFT" },
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

microsoftRouter.post("/sync-now", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (!ownerOrAdmin(req.userRole)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    runAllSyncsOnce(req.orgId!).catch((err) =>
      logger.error({ err, orgId: req.orgId }, "ms_manual_sync_failed"),
    );
    res.json({ ok: true, started: true });
  } catch (err) {
    next(err);
  }
});

microsoftRouter.get("/status", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const integration = await prisma.integration.findUnique({
      where: {
        organizationId_provider: {
          organizationId: req.orgId!,
          provider: "MICROSOFT",
        },
      },
      select: {
        id: true,
        status: true,
        lastSyncedAt: true,
        lastError: true,
        metadata: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    const counts = await prisma.$transaction([
      prisma.microsoftUser.count({ where: { organizationId: req.orgId! } }),
      prisma.microsoftMeeting.count({ where: { organizationId: req.orgId! } }),
      prisma.microsoftEmailDaily.count({ where: { organizationId: req.orgId! } }),
      prisma.dynamicsActivity.count({ where: { organizationId: req.orgId! } }),
      prisma.dynamicsOpportunity.count({ where: { organizationId: req.orgId! } }),
      prisma.dynamicsContact.count({ where: { organizationId: req.orgId! } }),
      prisma.dynamicsAccount.count({ where: { organizationId: req.orgId! } }),
      prisma.dynamicsSystemUser.count({ where: { organizationId: req.orgId! } }),
      prisma.phoneIndex.count({ where: { organizationId: req.orgId! } }),
    ]);
    res.json({
      integration,
      counts: {
        microsoftUsers: counts[0],
        meetings: counts[1],
        emailDays: counts[2],
        dynamicsActivities: counts[3],
        dynamicsOpportunities: counts[4],
        dynamicsContacts: counts[5],
        dynamicsAccounts: counts[6],
        dynamicsSystemUsers: counts[7],
        phoneIndexEntries: counts[8],
      },
    });
  } catch (err) {
    next(err);
  }
});
