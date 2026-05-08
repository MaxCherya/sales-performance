import type { Prisma } from "@prisma/client";
import type { Group, GroupColor, GroupDoc } from "./types.js";
import { prisma } from "./db.js";

const ALLOWED_COLORS: GroupColor[] = ["emerald", "violet", "amber", "sky", "rose", "teal"];

function emptyDoc(): GroupDoc {
  return { version: 1, updatedAt: new Date().toISOString(), groups: [] };
}

function isString(x: unknown): x is string {
  return typeof x === "string";
}

export function sanitizeGroupDoc(input: unknown): GroupDoc {
  if (!input || typeof input !== "object") return emptyDoc();
  const obj = input as Record<string, unknown>;
  const groupsRaw = Array.isArray(obj.groups) ? obj.groups : [];

  const seenIds = new Set<string>();
  const groups: Group[] = [];

  for (const g of groupsRaw) {
    if (!g || typeof g !== "object") continue;
    const r = g as Record<string, unknown>;
    const id = isString(r.id) ? r.id.trim() : "";
    const name = isString(r.name) ? r.name.trim() : "";
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);

    const color: GroupColor =
      isString(r.color) && (ALLOWED_COLORS as string[]).includes(r.color)
        ? (r.color as GroupColor)
        : "emerald";

    const members = Array.isArray(r.memberExtIds) ? r.memberExtIds.filter(isString) : [];
    groups.push({ id, name, color, memberExtIds: Array.from(new Set(members)) });
  }

  return {
    version: 1,
    updatedAt: isString(obj.updatedAt) ? obj.updatedAt : new Date().toISOString(),
    groups,
  };
}

export async function loadGroups(organizationId: string): Promise<GroupDoc> {
  const row = await prisma.organizationGroups.findUnique({
    where: { organizationId },
  });
  if (!row) return emptyDoc();
  return sanitizeGroupDoc(row.doc);
}

export async function saveGroups(organizationId: string, input: unknown): Promise<GroupDoc> {
  const sanitized = sanitizeGroupDoc(input);
  sanitized.updatedAt = new Date().toISOString();
  const docJson = sanitized as unknown as Prisma.InputJsonValue;
  await prisma.organizationGroups.upsert({
    where: { organizationId },
    update: { doc: docJson },
    create: { organizationId, doc: docJson },
  });
  return sanitized;
}
