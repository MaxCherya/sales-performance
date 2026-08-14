import { prisma } from "../../db.js";
import { logger } from "../../logger.js";
import { decryptJson } from "../../crypto.js";
import { RcClient, type RingCentralCredentials } from "../../ringcentral.js";

interface RcRep {
  extId: string;
  name: string;
  email: string | null;
}

async function listRingCentralReps(orgId: string): Promise<RcRep[]> {
  const integration = await prisma.integration.findUnique({
    where: {
      organizationId_provider: { organizationId: orgId, provider: "RINGCENTRAL" },
    },
  });
  if (!integration || integration.status !== "CONNECTED") return [];
  const creds = decryptJson<RingCentralCredentials>(
    Buffer.from(integration.encryptedCredentials),
  );
  try {
    const client = new RcClient(creds);
    const extensions = await client.fetchUserExtensions();
    return extensions.map((e) => ({
      extId: String(e.id),
      name:
        e.name?.trim() ||
        `${e.contact?.firstName ?? ""} ${e.contact?.lastName ?? ""}`.trim() ||
        `Ext ${e.extensionNumber || e.id}`,
      email: e.contact?.email?.toLowerCase() ?? null,
    }));
  } catch (err) {
    logger.warn({ err, orgId }, "rep_mapping_rc_fetch_failed");
    return [];
  }
}

/**
 * Auto-match reps across RingCentral, Microsoft, and Dynamics using lowercased
 * email as the join key. Preserves manual overrides (autoMatched=false rows).
 *
 * Strategy:
 *   1. Build candidate sets from each system keyed by lowercased email.
 *   2. For each email that exists in at least one system, upsert a RepMapping
 *      row. If a manual override exists, only fill in BLANK fields — don't
 *      overwrite manual choices.
 *   3. Leave email-less records (RC extensions without email, Microsoft users
 *      with no mail) as unmatched candidates surfaced by the UI.
 */
export async function autoMatchReps(orgId: string): Promise<{
  matched: number;
  unmatchedRc: number;
  unmatchedMs: number;
  unmatchedDyn: number;
}> {
  const [rcReps, msUsers, dynUsers, existing] = await Promise.all([
    listRingCentralReps(orgId),
    prisma.microsoftUser.findMany({
      where: { organizationId: orgId, isEnabled: true },
      select: { msObjectId: true, upn: true, mail: true, displayName: true },
    }),
    prisma.dynamicsSystemUser.findMany({
      where: { organizationId: orgId, isDisabled: false },
      select: { dynamicsSystemUserId: true, internalEmailAddress: true, fullName: true },
    }),
    prisma.repMapping.findMany({ where: { organizationId: orgId } }),
  ]);

  const rcByEmail = new Map<string, RcRep>();
  for (const r of rcReps) {
    if (r.email) rcByEmail.set(r.email.toLowerCase(), r);
  }
  const msByEmail = new Map<string, { msObjectId: string; upn: string; name: string }>();
  for (const u of msUsers) {
    const key = (u.mail ?? u.upn).toLowerCase();
    if (key) {
      msByEmail.set(key, { msObjectId: u.msObjectId, upn: u.upn, name: u.displayName });
    }
  }
  const dynByEmail = new Map<string, { dynamicsSystemUserId: string; name: string }>();
  for (const d of dynUsers) {
    if (d.internalEmailAddress) {
      dynByEmail.set(d.internalEmailAddress.toLowerCase(), {
        dynamicsSystemUserId: d.dynamicsSystemUserId,
        name: d.fullName ?? d.internalEmailAddress,
      });
    }
  }

  const allEmails = new Set<string>([
    ...rcByEmail.keys(),
    ...msByEmail.keys(),
    ...dynByEmail.keys(),
  ]);

  const existingByEmail = new Map(
    existing.filter((m) => m.email).map((m) => [m.email!.toLowerCase(), m]),
  );

  let matched = 0;
  for (const email of allEmails) {
    const rc = rcByEmail.get(email);
    const ms = msByEmail.get(email);
    const dyn = dynByEmail.get(email);
    const displayName = ms?.name ?? dyn?.name ?? rc?.name ?? email;

    const existingRow = existingByEmail.get(email);

    if (existingRow) {
      // Preserve manual overrides — only fill blanks.
      const data: Record<string, unknown> = {};
      if (!existingRow.rcExtId && rc) data.rcExtId = rc.extId;
      if (!existingRow.msObjectId && ms) data.msObjectId = ms.msObjectId;
      if (!existingRow.dynamicsSystemUserId && dyn) data.dynamicsSystemUserId = dyn.dynamicsSystemUserId;
      if (existingRow.displayName !== displayName) data.displayName = displayName;
      if (Object.keys(data).length > 0) {
        await prisma.repMapping.update({
          where: { id: existingRow.id },
          data,
        });
      }
    } else {
      await prisma.repMapping.create({
        data: {
          organizationId: orgId,
          displayName,
          email,
          rcExtId: rc?.extId ?? null,
          msObjectId: ms?.msObjectId ?? null,
          dynamicsSystemUserId: dyn?.dynamicsSystemUserId ?? null,
          autoMatched: true,
        },
      });
    }
    matched += 1;
  }

  // For records that have NO email, ensure an unmatched row exists keyed by id.
  // We use the extId / msObjectId / dynamicsSystemUserId as fallback identity.
  for (const r of rcReps) {
    if (r.email) continue;
    const existingExt = existing.find((m) => m.rcExtId === r.extId);
    if (!existingExt) {
      await prisma.repMapping.create({
        data: {
          organizationId: orgId,
          displayName: r.name,
          email: null,
          rcExtId: r.extId,
          autoMatched: true,
        },
      });
    }
  }

  // Counts for the UI: how many in each system have no mapping link?
  const allMappings = await prisma.repMapping.findMany({
    where: { organizationId: orgId },
    select: { rcExtId: true, msObjectId: true, dynamicsSystemUserId: true },
  });
  const mappedRcIds = new Set(allMappings.map((m) => m.rcExtId).filter(Boolean) as string[]);
  const mappedMsIds = new Set(allMappings.map((m) => m.msObjectId).filter(Boolean) as string[]);
  const mappedDynIds = new Set(
    allMappings.map((m) => m.dynamicsSystemUserId).filter(Boolean) as string[],
  );

  const unmatchedRc = rcReps.filter((r) => !mappedRcIds.has(r.extId)).length;
  const unmatchedMs = msUsers.filter((u) => !mappedMsIds.has(u.msObjectId)).length;
  const unmatchedDyn = dynUsers.filter(
    (d) => !mappedDynIds.has(d.dynamicsSystemUserId),
  ).length;

  logger.info(
    { orgId, matched, unmatchedRc, unmatchedMs, unmatchedDyn },
    "rep_mapping_auto_matched",
  );
  return { matched, unmatchedRc, unmatchedMs, unmatchedDyn };
}

export async function listMappingPickerData(orgId: string): Promise<{
  mappings: Array<{
    id: string;
    displayName: string;
    email: string | null;
    rcExtId: string | null;
    msObjectId: string | null;
    msObjectIdAliases: string[];
    retiredRcExtIds: string[];
    dynamicsSystemUserId: string | null;
    autoMatched: boolean;
  }>;
  rcReps: { extId: string; name: string; email: string | null }[];
  msUsers: { msObjectId: string; upn: string; mail: string | null; displayName: string }[];
  dynUsers: { dynamicsSystemUserId: string; fullName: string | null; email: string | null }[];
}> {
  const [mappings, rcReps, msUsers, dynUsers] = await Promise.all([
    prisma.repMapping.findMany({
      where: { organizationId: orgId },
      orderBy: { displayName: "asc" },
      select: {
        id: true,
        displayName: true,
        email: true,
        rcExtId: true,
        msObjectId: true,
        msObjectIdAliases: true,
        retiredRcExtIds: true,
        dynamicsSystemUserId: true,
        autoMatched: true,
      },
    }),
    listRingCentralReps(orgId),
    prisma.microsoftUser.findMany({
      where: { organizationId: orgId, isEnabled: true },
      orderBy: { displayName: "asc" },
      select: { msObjectId: true, upn: true, mail: true, displayName: true },
    }),
    prisma.dynamicsSystemUser.findMany({
      where: { organizationId: orgId, isDisabled: false },
      orderBy: { fullName: "asc" },
      select: {
        dynamicsSystemUserId: true,
        fullName: true,
        internalEmailAddress: true,
      },
    }),
  ]);
  return {
    mappings,
    rcReps,
    msUsers,
    dynUsers: dynUsers.map((d) => ({
      dynamicsSystemUserId: d.dynamicsSystemUserId,
      fullName: d.fullName,
      email: d.internalEmailAddress,
    })),
  };
}
