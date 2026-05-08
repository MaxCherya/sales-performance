import type { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth.js";
import { prisma } from "./db.js";
import { logger } from "./logger.js";

declare module "express-serve-static-core" {
  interface Request {
    userId?: string;
    userEmail?: string;
    orgId?: string;
    userRole?: string;
  }
}

/**
 * Reads the better-auth session, looks up the user's active organization, and
 * attaches userId/orgId/userRole to the request. Does NOT reject unauthenticated
 * requests — that's `requireAuth`'s job. This separation lets unauth'd requests
 * (login, signup, public health checks) hit later middleware cleanly.
 */
export async function authTenantMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session?.user) return next();

    req.userId = session.user.id;
    req.userEmail = session.user.email;

    const sessionOrgId = (session.session as { activeOrganizationId?: string | null })
      .activeOrganizationId;

    let orgId: string | null = sessionOrgId ?? null;
    if (!orgId) {
      const firstMember = await prisma.member.findFirst({
        where: { userId: session.user.id },
        orderBy: { createdAt: "asc" },
        select: { organizationId: true },
      });
      orgId = firstMember?.organizationId ?? null;
    }

    if (orgId) {
      const member = await prisma.member.findUnique({
        where: {
          organizationId_userId: { organizationId: orgId, userId: session.user.id },
        },
        select: { role: true },
      });
      if (member) {
        req.orgId = orgId;
        req.userRole = member.role;
      }
    }
  } catch (err) {
    logger.warn({ err }, "tenant_middleware_session_failed");
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.userId) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
}

export function requireOrg(req: Request, res: Response, next: NextFunction): void {
  if (!req.userId) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  if (!req.orgId) {
    res.status(403).json({ error: "no_active_organization" });
    return;
  }
  next();
}

export function requireRole(...allowed: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.userId) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    if (!req.userRole || !allowed.includes(req.userRole)) {
      res.status(403).json({ error: "forbidden", required: allowed });
      return;
    }
    next();
  };
}
