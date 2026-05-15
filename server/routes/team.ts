import { Router } from "express";
import { z } from "zod";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../auth.js";
import { prisma } from "../db.js";
import { auditFromReq } from "../audit.js";
import { logger } from "../logger.js";
import { readLimiter, writeLimiter } from "../security.js";
import { requireAuth, requireOrg } from "../tenant.js";

export const teamRouter: Router = Router();

function isAdmin(role: string | undefined): boolean {
  return role === "owner" || role === "admin";
}

teamRouter.get("/members", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const members = await prisma.member.findMany({
      where: { organizationId: req.orgId! },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        role: true,
        createdAt: true,
        userId: true,
        user: {
          select: { id: true, name: true, email: true, image: true, createdAt: true },
        },
      },
    });
    const invitations = await prisma.invitation.findMany({
      where: { organizationId: req.orgId!, status: "pending" },
      orderBy: { id: "desc" },
      select: {
        id: true,
        email: true,
        role: true,
        expiresAt: true,
        inviter: { select: { name: true, email: true } },
      },
    });
    res.json({ members, invitations });
  } catch (err) {
    next(err);
  }
});

const updateRoleSchema = z.object({
  role: z.enum(["owner", "admin", "member"]),
});

teamRouter.patch(
  "/members/:id",
  writeLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      if (!isAdmin(req.userRole)) {
        res.status(403).json({ error: "forbidden" });
        return;
      }
      const { role } = updateRoleSchema.parse(req.body);
      const memberId = String(req.params.id);
      const member = await prisma.member.findFirst({
        where: { id: memberId, organizationId: req.orgId! },
      });
      if (!member) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      // Prevent removing the last owner.
      if (member.role === "owner" && role !== "owner") {
        const otherOwners = await prisma.member.count({
          where: {
            organizationId: req.orgId!,
            role: "owner",
            NOT: { id: member.id },
          },
        });
        if (otherOwners === 0) {
          res.status(400).json({ error: "cannot_demote_last_owner" });
          return;
        }
      }
      const updated = await prisma.member.update({
        where: { id: member.id },
        data: { role },
      });
      await auditFromReq(req, {
        action: "member.role_changed",
        targetType: "member",
        targetId: member.id,
        metadata: { from: member.role, to: role, userId: member.userId },
      });
      res.json({ id: updated.id, role: updated.role });
    } catch (err) {
      next(err);
    }
  },
);

teamRouter.delete(
  "/members/:id",
  writeLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      if (!isAdmin(req.userRole)) {
        res.status(403).json({ error: "forbidden" });
        return;
      }
      const memberId = String(req.params.id);
      const member = await prisma.member.findFirst({
        where: { id: memberId, organizationId: req.orgId! },
      });
      if (!member) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      if (member.userId === req.userId) {
        res.status(400).json({ error: "cannot_remove_self" });
        return;
      }
      if (member.role === "owner") {
        const otherOwners = await prisma.member.count({
          where: {
            organizationId: req.orgId!,
            role: "owner",
            NOT: { id: member.id },
          },
        });
        if (otherOwners === 0) {
          res.status(400).json({ error: "cannot_remove_last_owner" });
          return;
        }
      }
      await prisma.member.delete({ where: { id: member.id } });
      await auditFromReq(req, {
        action: "member.removed",
        targetType: "member",
        targetId: member.id,
        metadata: { userId: member.userId },
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

const inviteSchema = z.object({
  email: z.string().email().max(200),
  role: z.enum(["admin", "member"]).default("member"),
  expiresInDays: z.number().int().min(1).max(60).optional(),
});

teamRouter.post("/invitations", writeLimiter, requireOrg, async (req, res, next) => {
  try {
    if (!isAdmin(req.userRole)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    const { email, role, expiresInDays } = inviteSchema.parse(req.body);

    // If user is already a member, reject.
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      const alreadyMember = await prisma.member.findUnique({
        where: {
          organizationId_userId: {
            organizationId: req.orgId!,
            userId: existingUser.id,
          },
        },
      });
      if (alreadyMember) {
        res.status(409).json({ error: "already_member" });
        return;
      }
    }

    const expiresAt = new Date(
      Date.now() + (expiresInDays ?? 7) * 24 * 60 * 60 * 1000,
    );
    const inv = await prisma.invitation.create({
      data: {
        organizationId: req.orgId!,
        email: email.toLowerCase(),
        role,
        status: "pending",
        expiresAt,
        inviterId: req.userId!,
      },
    });
    await auditFromReq(req, {
      action: "member.invited",
      targetType: "invitation",
      targetId: inv.id,
      metadata: { email, role },
    });

    // TODO(phase-5): send email via SMTP. For now, return the invitation id —
    // owner can copy a manual signup link. Once email is wired, replace with
    // a tokenized accept URL.
    res.json({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      expiresAt: inv.expiresAt,
    });
  } catch (err) {
    next(err);
  }
});

teamRouter.delete(
  "/invitations/:id",
  writeLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      if (!isAdmin(req.userRole)) {
        res.status(403).json({ error: "forbidden" });
        return;
      }
      const invitationId = String(req.params.id);
      const inv = await prisma.invitation.findFirst({
        where: { id: invitationId, organizationId: req.orgId! },
      });
      if (!inv) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      await prisma.invitation.update({
        where: { id: inv.id },
        data: { status: "canceled" },
      });
      await auditFromReq(req, {
        action: "invitation.revoked",
        targetType: "invitation",
        targetId: inv.id,
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

// Public lookup — returns the metadata the accept page needs to render
// ("you're invited to <org> as <role>") without requiring auth, so a
// not-yet-signed-up recipient can see the context before they create an
// account. The invitation id is a cuid and acts as the bearer token.
teamRouter.get(
  "/invitations/:id/lookup",
  readLimiter,
  async (req, res, next) => {
    try {
      const invitationId = String(req.params.id);
      const inv = await prisma.invitation.findUnique({
        where: { id: invitationId },
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          expiresAt: true,
          organization: { select: { name: true } },
          inviter: { select: { name: true, email: true } },
        },
      });
      if (!inv) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json({
        id: inv.id,
        email: inv.email,
        role: inv.role,
        status: inv.status,
        expiresAt: inv.expiresAt,
        organizationName: inv.organization.name,
        inviter: inv.inviter,
      });
    } catch (err) {
      next(err);
    }
  },
);

teamRouter.post(
  "/invitations/:id/accept",
  writeLimiter,
  requireAuth,
  async (req, res, next) => {
    try {
      const invitationId = String(req.params.id);
      const inv = await prisma.invitation.findUnique({
        where: { id: invitationId },
      });
      if (!inv) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      if (inv.status !== "pending") {
        res
          .status(409)
          .json({ error: "invitation_not_pending", status: inv.status });
        return;
      }
      if (inv.expiresAt.getTime() < Date.now()) {
        res.status(410).json({ error: "expired" });
        return;
      }
      if (
        inv.email.toLowerCase() !== (req.userEmail ?? "").toLowerCase()
      ) {
        res
          .status(403)
          .json({ error: "email_mismatch", invitedEmail: inv.email });
        return;
      }

      // Wrap member creation + invitation flip + stub-workspace pruning in a
      // single DB transaction so a crash partway through doesn't leave the
      // user as a member with the invitation still pending (which would then
      // 409 on retry) or orphan stub orgs. setActiveOrganization stays
      // outside the tx since it touches session state, not DB state that
      // needs rollback.
      await prisma.$transaction(async (tx) => {
        const existingMember = await tx.member.findUnique({
          where: {
            organizationId_userId: {
              organizationId: inv.organizationId,
              userId: req.userId!,
            },
          },
        });
        if (!existingMember) {
          await tx.member.create({
            data: {
              organizationId: inv.organizationId,
              userId: req.userId!,
              role: inv.role,
            },
          });
        }

        await tx.invitation.update({
          where: { id: inv.id },
          data: { status: "accepted" },
        });

        // If the user only landed in this app via the auto-created "<Name>'s
        // Workspace" stub (better-auth's signup hook makes one when no other
        // org claim applies), prune it so the dashboard doesn't show two orgs.
        const otherMemberships = await tx.member.findMany({
          where: {
            userId: req.userId!,
            NOT: { organizationId: inv.organizationId },
          },
          include: {
            organization: {
              include: {
                _count: { select: { members: true, invitations: true } },
              },
            },
          },
        });
        for (const m of otherMemberships) {
          if (
            m.role === "owner" &&
            m.organization._count.members === 1 &&
            m.organization._count.invitations === 0
          ) {
            await tx.organization.delete({
              where: { id: m.organizationId },
            });
          }
        }
      });

      // Switch the user's active org so the next /api/me + /api/stats
      // requests resolve to the newly-joined org instead of falling back
      // to whatever createdAt-ordered membership the session has.
      try {
        await auth.api.setActiveOrganization({
          headers: fromNodeHeaders(req.headers),
          body: { organizationId: inv.organizationId },
        });
      } catch (err) {
        logger.warn({ err }, "set_active_org_after_accept_failed");
      }

      await auditFromReq(req, {
        action: "invitation.accepted",
        targetType: "invitation",
        targetId: inv.id,
        metadata: {
          organizationId: inv.organizationId,
          role: inv.role,
        },
      });

      res.json({ ok: true, organizationId: inv.organizationId });
    } catch (err) {
      next(err);
    }
  },
);
