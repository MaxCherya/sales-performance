import { randomBytes } from "node:crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { getStats } from "../cache.js";
import { ensureFresh } from "../poller.js";
import { auditFromReq } from "../audit.js";
import { authLimiter, readLimiter, writeLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";
import { scopeStats } from "../scope.js";
import { sanitizeGroupDoc } from "../groups.js";
import { computeGroupKpis } from "../kpi.js";

export const tvRouter: Router = Router();

const createTokenSchema = z.object({
  name: z.string().min(1).max(80),
  expiresInDays: z.number().int().min(1).max(365).optional(),
  groupIds: z.array(z.string().min(1).max(64)).max(50).optional(),
});

function newTokenString(): string {
  return randomBytes(24).toString("base64url");
}

function isAdmin(role: string | undefined): boolean {
  return role === "owner" || role === "admin";
}

// ─── owner/admin: manage tokens ──────────────────────────────────────────────
tvRouter.get("/tokens", readLimiter, requireOrg, async (req, res, next) => {
  try {
    if (!isAdmin(req.userRole)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const tokens = await prisma.tvToken.findMany({
      where: { organizationId: req.orgId! },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        token: true,
        groupIds: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
        createdAt: true,
        createdBy: { select: { name: true, email: true } },
      },
    });
    res.json({ tokens });
  } catch (err) {
    next(err);
  }
});

tvRouter.post("/tokens", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (!isAdmin(req.userRole)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const { name, expiresInDays, groupIds } = createTokenSchema.parse(req.body);

    // Validate that the requested group IDs actually belong to this org's
    // groups doc — otherwise the token would dereference to nothing.
    let scopedGroupIds: string[] = [];
    if (groupIds && groupIds.length > 0) {
      const docRow = await prisma.organizationGroups.findUnique({
        where: { organizationId: req.orgId! },
      });
      const doc = sanitizeGroupDoc(docRow?.doc);
      const known = new Set(doc.groups.map((g) => g.id));
      scopedGroupIds = groupIds.filter((id) => known.has(id));
      if (scopedGroupIds.length === 0) {
        res.status(400).json({ error: "no_valid_groups" });
        return;
      }
    }

    const token = newTokenString();
    const expiresAt = expiresInDays
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
      : null;
    const created = await prisma.tvToken.create({
      data: {
        organizationId: req.orgId!,
        name,
        token,
        groupIds: scopedGroupIds,
        expiresAt,
        createdById: req.userId ?? null,
      },
    });
    await auditFromReq(req, {
      action: "tv_token.created",
      targetType: "tv_token",
      targetId: created.id,
      metadata: { name, expiresInDays: expiresInDays ?? null, groupIds: scopedGroupIds },
    });
    res.json({
      id: created.id,
      name: created.name,
      token: created.token,
      groupIds: created.groupIds,
      expiresAt: created.expiresAt,
      createdAt: created.createdAt,
    });
  } catch (err) {
    next(err);
  }
});

tvRouter.delete("/tokens/:id", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (!isAdmin(req.userRole)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const tokenId = String(req.params.id);
    const tok = await prisma.tvToken.findFirst({
      where: { id: tokenId, organizationId: req.orgId! },
    });
    if (!tok) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    await prisma.tvToken.update({
      where: { id: tok.id },
      data: { revokedAt: new Date() },
    });
    await auditFromReq(req, {
      action: "tv_token.revoked",
      targetType: "tv_token",
      targetId: tok.id,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ─── public: TV display data (no auth, scoped by token) ──────────────────────
const dataQuerySchema = z.object({
  token: z.string().min(8).max(120),
  range: z.enum(["today", "yesterday", "week", "month", "thisMonth", "lastMonth"]).default("today"),
});

tvRouter.get(
  "/data",
  authLimiter, // tighter limit since it's unauthenticated
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token, range } = dataQuerySchema.parse(req.query);
      const tok = await prisma.tvToken.findUnique({ where: { token } });
      if (!tok || tok.revokedAt || (tok.expiresAt && tok.expiresAt < new Date())) {
        res.status(404).json({ error: "invalid_token" });
        return;
      }
      // Best-effort lastUsedAt update (don't await failures).
      prisma.tvToken
        .update({ where: { id: tok.id }, data: { lastUsedAt: new Date() } })
        .catch(() => {});

      await ensureFresh(tok.organizationId, range);
      const cached = getStats(tok.organizationId, range);
      if (!cached) {
        res.status(503).json({ error: "warming_up" });
        return;
      }

      let payload = cached.data;
      const scopedGroupNames: string[] = [];

      if (tok.groupIds.length > 0) {
        const docRow = await prisma.organizationGroups.findUnique({
          where: { organizationId: tok.organizationId },
        });
        const doc = sanitizeGroupDoc(docRow?.doc);
        const requested = new Set(tok.groupIds);
        const memberExtIds = new Set<string>();
        for (const g of doc.groups) {
          if (!requested.has(g.id)) continue;
          scopedGroupNames.push(g.name);
          for (const ext of g.memberExtIds) memberExtIds.add(ext);
        }
        payload = scopeStats(cached.data, memberExtIds);
      }

      res.json({
        ...payload,
        cacheAgeMs: Date.now() - cached.updatedAt,
        tokenName: tok.name,
        scopedGroups: scopedGroupNames,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── public: KPI-based TV data (new rotating-slides view) ────────────────────
// Returns { today, week } for the FIRST group attached to the token. The
// legacy /api/tv/data endpoint remains for anything still using it, but the
// new TV UI reads only from here.
const kpisQuerySchema = z.object({
  token: z.string().min(8).max(120),
});

tvRouter.get("/kpis", authLimiter, async (req, res, next) => {
  try {
    const { token } = kpisQuerySchema.parse(req.query);
    const tok = await prisma.tvToken.findUnique({ where: { token } });
    if (!tok || tok.revokedAt || (tok.expiresAt && tok.expiresAt < new Date())) {
      res.status(404).json({ error: "invalid_token" });
      return;
    }
    if (tok.groupIds.length === 0) {
      res.status(400).json({ error: "token_has_no_group" });
      return;
    }
    // Fire-and-forget lastUsedAt.
    prisma.tvToken
      .update({ where: { id: tok.id }, data: { lastUsedAt: new Date() } })
      .catch(() => {});

    const groupId = tok.groupIds[0]!;
    const [today, week] = await Promise.all([
      computeGroupKpis(tok.organizationId, groupId, "today"),
      computeGroupKpis(tok.organizationId, groupId, "week"),
    ]);
    if (!today || !week) {
      res.status(404).json({ error: "group_not_found" });
      return;
    }
    res.json({ today, week, tokenName: tok.name });
  } catch (err) {
    next(err);
  }
});
