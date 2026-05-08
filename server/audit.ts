import type { Request } from "express";
import { prisma } from "./db.js";
import { logger } from "./logger.js";

export interface AuditEvent {
  action: string;
  organizationId?: string | null;
  actorUserId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only audit trail. Failures here are logged but not surfaced to the
 * caller — never block a real request because the audit log is having a bad
 * day. For SOC2 we'd switch to an immutable backing store.
 */
export async function audit(event: AuditEvent): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: event.action,
        organizationId: event.organizationId ?? null,
        actorUserId: event.actorUserId ?? null,
        targetType: event.targetType ?? null,
        targetId: event.targetId ?? null,
        ipAddress: event.ipAddress ?? null,
        userAgent: event.userAgent ?? null,
        metadata: (event.metadata ?? {}) as object,
      },
    });
  } catch (err) {
    logger.error({ err, event }, "audit_write_failed");
  }
}

export function auditFromReq(
  req: Request,
  partial: Omit<AuditEvent, "ipAddress" | "userAgent" | "actorUserId" | "organizationId"> & {
    actorUserId?: string | null;
    organizationId?: string | null;
  },
): Promise<void> {
  return audit({
    ...partial,
    actorUserId: partial.actorUserId ?? req.userId ?? null,
    organizationId: partial.organizationId ?? req.orgId ?? null,
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  });
}
