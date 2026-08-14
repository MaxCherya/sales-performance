import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { auditFromReq } from "../audit.js";
import { readLimiter, writeLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";
import {
  autoMatchReps,
  listMappingPickerData,
} from "../integrations/microsoft/repMapping.js";

export const repMappingRouter: Router = Router();

repMappingRouter.get("/", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const data = await listMappingPickerData(req.orgId!);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

const patchSchema = z.object({
  displayName: z.string().min(1).max(160).optional(),
  rcExtId: z.string().nullable().optional(),
  msObjectId: z.string().nullable().optional(),
  dynamicsSystemUserId: z.string().nullable().optional(),
  // Additional Entra IDs that belong to this same rep (shared mailboxes,
  // deprecated accounts). Meetings organized by any of these are attributed
  // to this rep. Full-list replace semantics.
  msObjectIdAliases: z.array(z.string().min(1).max(80)).max(20).optional(),
  // Previous RC extensions this rep held. Calls made under these attribute
  // to this rep.
  retiredRcExtIds: z.array(z.string().min(1).max(40)).max(20).optional(),
});

repMappingRouter.patch("/:id", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (req.userRole !== "owner" && req.userRole !== "admin") {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const id = String(req.params.id);
    const patch = patchSchema.parse(req.body);
    const row = await prisma.repMapping.findFirst({
      where: { id, organizationId: req.orgId! },
    });
    if (!row) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const updated = await prisma.repMapping.update({
      where: { id },
      data: {
        ...patch,
        autoMatched: false,
        updatedByUserId: req.userId ?? null,
      },
    });
    await auditFromReq(req, {
      action: "rep_mapping.updated",
      targetType: "rep_mapping",
      targetId: id,
      metadata: { patch },
    });
    res.json({ mapping: updated });
  } catch (err) {
    next(err);
  }
});

repMappingRouter.delete("/:id", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (req.userRole !== "owner" && req.userRole !== "admin") {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const id = String(req.params.id);
    const row = await prisma.repMapping.findFirst({
      where: { id, organizationId: req.orgId! },
    });
    if (!row) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    await prisma.repMapping.delete({ where: { id } });
    await auditFromReq(req, {
      action: "rep_mapping.deleted",
      targetType: "rep_mapping",
      targetId: id,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

repMappingRouter.post(
  "/auto-rematch",
  writeLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      if (req.userRole !== "owner" && req.userRole !== "admin") {
        res.status(403).json({ error: "forbidden" });
        return;
      }
      const result = await autoMatchReps(req.orgId!);
      await auditFromReq(req, {
        action: "rep_mapping.auto_rematched",
        targetType: "organization",
        targetId: req.orgId,
        metadata: result,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);
