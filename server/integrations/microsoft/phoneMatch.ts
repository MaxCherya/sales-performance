import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { prisma } from "../../db.js";

/**
 * Normalize a free-form phone string to E.164 (`+15551234567`).
 * Defaults the country to US if no country code is present — the dashboard's
 * primary tenant is North-America-centric. Returns null when the string can't
 * be parsed (e.g. extension-only numbers).
 */
export function toE164(raw: string | null | undefined, defaultCountry: CountryCode = "US"): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  try {
    const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
    if (parsed && parsed.isValid()) return parsed.number;
    // Fallback: strip everything except + and digits; if that gives us 7+
    // digits, treat it as a best-effort match key. (Avoids losing all calls
    // when reps dial extensions or numbers Dynamics never normalized.)
    const stripped = trimmed.replace(/[^\d+]/g, "");
    if (stripped.length >= 7) {
      return stripped.startsWith("+") ? stripped : `+${stripped.replace(/^0+/, "")}`;
    }
    return null;
  } catch {
    return null;
  }
}

export interface PhoneMatch {
  e164: string;
  recordType: "contact" | "account";
  recordId: string;
  recordName: string | null;
  parentId: string | null;
  parentName: string | null;
}

/** O(1) lookup against the rebuilt PhoneIndex table for an org. */
export async function lookupByPhone(
  orgId: string,
  rawPhone: string | null | undefined,
): Promise<PhoneMatch | null> {
  const e164 = toE164(rawPhone);
  if (!e164) return null;
  const row = await prisma.phoneIndex.findFirst({
    where: { organizationId: orgId, e164 },
    select: {
      e164: true,
      recordType: true,
      recordId: true,
      recordName: true,
      parentId: true,
      parentName: true,
    },
  });
  if (!row) return null;
  return {
    e164: row.e164,
    recordType: row.recordType as "contact" | "account",
    recordId: row.recordId,
    recordName: row.recordName,
    parentId: row.parentId,
    parentName: row.parentName,
  };
}

/**
 * Batch lookup — much faster than N round-trips when enriching a call list.
 * Returns a map keyed by E.164 number.
 */
export async function lookupByPhones(
  orgId: string,
  rawPhones: (string | null | undefined)[],
): Promise<Map<string, PhoneMatch>> {
  const keys = new Set<string>();
  for (const raw of rawPhones) {
    const e164 = toE164(raw);
    if (e164) keys.add(e164);
  }
  if (keys.size === 0) return new Map();
  const rows = await prisma.phoneIndex.findMany({
    where: { organizationId: orgId, e164: { in: Array.from(keys) } },
    select: {
      e164: true,
      recordType: true,
      recordId: true,
      recordName: true,
      parentId: true,
      parentName: true,
    },
  });
  const out = new Map<string, PhoneMatch>();
  for (const r of rows) {
    if (out.has(r.e164)) continue; // first match wins
    out.set(r.e164, {
      e164: r.e164,
      recordType: r.recordType as "contact" | "account",
      recordId: r.recordId,
      recordName: r.recordName,
      parentId: r.parentId,
      parentName: r.parentName,
    });
  }
  return out;
}
