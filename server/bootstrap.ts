import { promises as fs } from "node:fs";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { encryptJson } from "./crypto.js";
import { env } from "./env.js";
import { sanitizeGroupDoc } from "./groups.js";
import { logger } from "./logger.js";
import { resolveGroupsFile } from "./paths.js";

export const DEFAULT_ORG_SLUG = "default";

export interface RingCentralCredentials {
  clientId: string;
  clientSecret: string;
  jwt: string;
  server: string;
}

/**
 * Ensure a default Organization exists. In Phase 1 the app is still
 * single-tenant, but the data model is multi-tenant ready. Phase 2 turns
 * this into "first user signs up → creates their own org".
 */
async function ensureDefaultOrg() {
  return prisma.organization.upsert({
    where: { slug: DEFAULT_ORG_SLUG },
    update: {},
    create: {
      slug: DEFAULT_ORG_SLUG,
      name: "Default Organization",
    },
  });
}

/**
 * If RC_* env vars are set AND the default org has no RingCentral integration
 * yet, seed one from env. This is a one-time migration helper — after the
 * first successful boot, RC_* in env can be removed.
 */
async function seedRingCentralIntegrationFromEnv(orgId: string): Promise<void> {
  const existing = await prisma.integration.findUnique({
    where: { organizationId_provider: { organizationId: orgId, provider: "RINGCENTRAL" } },
  });
  if (existing) return;

  if (!env.RC_CLIENT_ID || !env.RC_CLIENT_SECRET || !env.RC_JWT) {
    logger.warn(
      { orgId },
      "no_ringcentral_integration_and_no_env_to_seed_from",
    );
    return;
  }

  const creds: RingCentralCredentials = {
    clientId: env.RC_CLIENT_ID,
    clientSecret: env.RC_CLIENT_SECRET,
    jwt: env.RC_JWT,
    server: env.RC_SERVER,
  };

  await prisma.integration.create({
    data: {
      organizationId: orgId,
      provider: "RINGCENTRAL",
      status: "CONNECTED",
      encryptedCredentials: new Uint8Array(encryptJson(creds)),
      metadata: { seededFromEnv: true, seededAt: new Date().toISOString() },
    },
  });

  logger.info({ orgId }, "ringcentral_integration_seeded_from_env");
}

/**
 * If a legacy groups.json exists on disk and the DB has no groups doc for the
 * org, migrate the file's contents into the DB. After that the file is no
 * longer read.
 */
async function migrateLegacyGroupsJson(orgId: string): Promise<void> {
  const existing = await prisma.organizationGroups.findUnique({
    where: { organizationId: orgId },
  });
  if (existing) return;

  const groupsFile = resolveGroupsFile();
  let raw: string;
  try {
    raw = await fs.readFile(groupsFile, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
    logger.warn({ err }, "groups_legacy_read_failed");
    return;
  }

  try {
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeGroupDoc(parsed);
    if (sanitized.groups.length === 0) return;
    await prisma.organizationGroups.create({
      data: {
        organizationId: orgId,
        doc: sanitized as unknown as Prisma.InputJsonValue,
      },
    });
    logger.info(
      { orgId, groups: sanitized.groups.length },
      "groups_migrated_from_legacy_json",
    );
  } catch (err) {
    logger.warn({ err }, "groups_legacy_parse_failed");
  }
}

export async function bootstrap(): Promise<{ defaultOrgId: string }> {
  const org = await ensureDefaultOrg();
  await seedRingCentralIntegrationFromEnv(org.id);
  await migrateLegacyGroupsJson(org.id);
  return { defaultOrgId: org.id };
}
