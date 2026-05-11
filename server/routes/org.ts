import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { auditFromReq } from "../audit.js";
import { readLimiter, writeLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";

export const orgRouter: Router = Router();

const updateOrgSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/, {
      message: "Slug must be lowercase letters, digits, and hyphens",
    })
    .optional(),
  logo: z.string().url().max(2000).nullable().optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, {
      message: "Currency must be a 3-letter ISO code (e.g. USD, GBP, EUR)",
    })
    .optional(),
});

orgRouter.get("/", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const org = await prisma.organization.findUnique({
      where: { id: req.orgId! },
      select: {
        id: true,
        name: true,
        slug: true,
        logo: true,
        currency: true,
        createdAt: true,
        _count: { select: { members: true, invitations: true } },
      },
    });
    res.json({ org });
  } catch (err) {
    next(err);
  }
});

orgRouter.patch("/", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (req.userRole !== "owner") {
      res.status(403).json({ error: "forbidden", required: ["owner"] });
      return;
    }
    const patch = updateOrgSchema.parse(req.body);

    if (patch.slug) {
      const conflict = await prisma.organization.findFirst({
        where: { slug: patch.slug, NOT: { id: req.orgId! } },
        select: { id: true },
      });
      if (conflict) {
        res.status(409).json({ error: "slug_taken" });
        return;
      }
    }

    const before = await prisma.organization.findUnique({
      where: { id: req.orgId! },
      select: { name: true, slug: true, logo: true, currency: true },
    });

    const updated = await prisma.organization.update({
      where: { id: req.orgId! },
      data: patch,
      select: { id: true, name: true, slug: true, logo: true, currency: true },
    });

    await auditFromReq(req, {
      action: "organization.updated",
      targetType: "organization",
      targetId: updated.id,
      metadata: { before, after: updated },
    });

    res.json({ org: updated });
  } catch (err) {
    next(err);
  }
});
