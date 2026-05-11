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

interface MicrosoftCredentials {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  dynamicsUrl: string;
}

/**
 * Like the RC seeder — if MS_TENANT_ID / MS_CLIENT_ID / MS_CLIENT_SECRET /
 * DYNAMICS_URL are set AND no Microsoft integration row exists yet, create one
 * marked CONNECTED so the scheduler picks it up on the next boot.
 *
 * After the first successful boot the env vars can be removed.
 */
async function seedMicrosoftIntegrationFromEnv(orgId: string): Promise<void> {
  const existing = await prisma.integration.findUnique({
    where: { organizationId_provider: { organizationId: orgId, provider: "MICROSOFT" } },
  });
  if (existing) return;

  if (
    !env.MS_TENANT_ID ||
    !env.MS_CLIENT_ID ||
    !env.MS_CLIENT_SECRET ||
    !env.DYNAMICS_URL
  ) {
    logger.debug({ orgId }, "no_microsoft_env_to_seed_from");
    return;
  }

  const creds: MicrosoftCredentials = {
    tenantId: env.MS_TENANT_ID,
    clientId: env.MS_CLIENT_ID,
    clientSecret: env.MS_CLIENT_SECRET,
    dynamicsUrl: env.DYNAMICS_URL.replace(/\/+$/, ""),
  };

  await prisma.integration.create({
    data: {
      organizationId: orgId,
      provider: "MICROSOFT",
      status: "CONNECTED",
      encryptedCredentials: new Uint8Array(encryptJson(creds)),
      metadata: {
        seededFromEnv: true,
        seededAt: new Date().toISOString(),
        dynamicsUrl: creds.dynamicsUrl,
      },
    },
  });

  logger.info({ orgId }, "microsoft_integration_seeded_from_env");
}

export async function bootstrap(): Promise<{ defaultOrgId: string }> {
  const org = await ensureDefaultOrg();
  await seedRingCentralIntegrationFromEnv(org.id);
  await seedMicrosoftIntegrationFromEnv(org.id);
  await migrateLegacyGroupsJson(org.id);
  return { defaultOrgId: org.id };
}
