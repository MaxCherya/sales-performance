import { Router } from "express";
import { z } from "zod";
import { getOrgRawCalls, getRawCall } from "../cache.js";
import { getOrgRcClient } from "../poller.js";
import { lookupByPhone, toE164 } from "../integrations/microsoft/phoneMatch.js";
import { getOrgMicrosoftClient } from "../integrations/microsoft/poller.js";
import { prisma } from "../db.js";
import { logger } from "../logger.js";
import { readLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";

// LRU-ish cache of recording bytes. Key MUST include orgId — otherwise an
// authenticated user in org B can hit a recording cached by org A and walk out
// with another tenant's call audio. The recording authz check below already
// verifies the recordingId belongs to a call in the caller's org, but
// defense-in-depth: the cache itself is keyed per-org so even a logic bug
// can't leak across tenants.
interface CachedAudio {
  bytes: Buffer;
  contentType: string;
  fetchedAt: number;
}
const audioCache = new Map<string, CachedAudio>();
const AUDIO_CACHE_TTL_MS = 30 * 60_000;
const AUDIO_CACHE_MAX_ENTRIES = 50;

const audioCacheKey = (orgId: string, recordingId: string): string =>
  `${orgId}::${recordingId}`;

function pruneAudioCache(): void {
  const now = Date.now();
  for (const [k, v] of audioCache) {
    if (now - v.fetchedAt > AUDIO_CACHE_TTL_MS) audioCache.delete(k);
  }
  if (audioCache.size > AUDIO_CACHE_MAX_ENTRIES) {
    const entries = Array.from(audioCache.entries()).sort(
      (a, b) => a[1].fetchedAt - b[1].fetchedAt,
    );
    const drop = entries.slice(0, audioCache.size - AUDIO_CACHE_MAX_ENTRIES);
    for (const [k] of drop) audioCache.delete(k);
  }
}

// Check that recordingId is genuinely owned by this org — i.e. there exists a
// raw RC call record in the org's cache whose recording.id (or leg.recording.id)
// matches. Without this, the recordingId itself becomes a bearer token: anyone
// who knows or guesses it could fetch a recording against their own RC tenant.
function orgOwnsRecording(orgId: string, recordingId: string): boolean {
  const calls = getOrgRawCalls(orgId);
  for (const r of calls) {
    if (r.recording?.id === recordingId) return true;
    if (r.legs?.some((l) => l.recording?.id === recordingId)) return true;
  }
  return false;
}

export const callsRouter: Router = Router();

const callIdSchema = z.string().min(1).max(80).regex(/^[\w.-]+$/);
const recordingIdSchema = z.string().min(1).max(80).regex(/^[\w.-]+$/);

// Full call detail (cached raw record + CRM contact match + recent activity).
callsRouter.get("/:id", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const id = callIdSchema.parse(req.params.id);
    const record = getRawCall(req.orgId!, id);
    if (!record) {
      res.status(404).json({ error: "not_found" });
      return;
    }

    // Best-effort CRM enrichment: find the counterparty's number, look it up
    // in PhoneIndex, then pull a short activity history so the modal can show
    // "Acme Corp · 3 calls this week, 1 email" instead of just a raw record.
    const counterpartyNumber =
      record.direction === "Outbound"
        ? record.to?.phoneNumber
        : record.from?.phoneNumber;
    const contact = await lookupByPhone(req.orgId!, counterpartyNumber);

    let crm: {
      type: "contact" | "account";
      id: string;
      name: string | null;
      parentName: string | null;
      email: string | null;
      phones: string[];
      // Quick activity rollup for THIS contact/account in the last 90d.
      recentActivities: number;
      openOpportunities: number;
      openPipelineValue: number;
      dynamicsUrl: string | null;
    } | null = null;

    if (contact) {
      // Pull a few related signals so the modal isn't just "matched, here's the
      // name". These are tiny single-row queries; the modal already paid for
      // its own roundtrip so this latency is negligible.
      const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60_000);
      let email: string | null = null;
      let phones: string[] = [];
      let openOpps: { _count: number; _sum: { estimatedValue: number | null } } = {
        _count: 0,
        _sum: { estimatedValue: null },
      };
      let acts = 0;

      if (contact.recordType === "contact") {
        const c = await prisma.dynamicsContact.findUnique({
          where: {
            organizationId_dynamicsContactId: {
              organizationId: req.orgId!,
              dynamicsContactId: contact.recordId,
            },
          },
          select: {
            email: true,
            telephone1: true,
            telephone2: true,
            mobilePhone: true,
          },
        });
        email = c?.email ?? null;
        phones = [c?.telephone1, c?.telephone2, c?.mobilePhone].filter(
          (p): p is string => !!p,
        );
      } else {
        const a = await prisma.dynamicsAccount.findUnique({
          where: {
            organizationId_dynamicsAccountId: {
              organizationId: req.orgId!,
              dynamicsAccountId: contact.recordId,
            },
          },
          select: { telephone1: true, telephone2: true, mainPhone: true },
        });
        phones = [a?.telephone1, a?.telephone2, a?.mainPhone].filter(
          (p): p is string => !!p,
        );
        // Open opportunities count + value belong to the ACCOUNT, not contacts.
        const oppAgg = await prisma.dynamicsOpportunity.aggregate({
          where: {
            organizationId: req.orgId!,
            customerId: contact.recordId,
            stateCode: 0,
          },
          _count: true,
          _sum: { estimatedValue: true },
        });
        openOpps = { _count: oppAgg._count, _sum: oppAgg._sum };
      }

      // Activity count in the last 90 days for this contact/account.
      const actCount = await prisma.dynamicsActivity.count({
        where: {
          organizationId: req.orgId!,
          regardingObjectId: contact.recordId,
          OR: [
            { scheduledStart: { gte: ninetyDaysAgo } },
            {
              AND: [
                { scheduledStart: null },
                { modifiedOn: { gte: ninetyDaysAgo } },
              ],
            },
          ],
        },
      });
      acts = actCount;

      // Deep link into Dynamics — needs the org's Dynamics base URL.
      let dynamicsBaseUrl: string | null = null;
      try {
        const msClient = await getOrgMicrosoftClient(req.orgId!);
        dynamicsBaseUrl = msClient?.dynamicsBaseUrl ?? null;
      } catch {
        /* fall through with null */
      }
      const dynamicsUrl = dynamicsBaseUrl
        ? `${dynamicsBaseUrl}/main.aspx?etn=${contact.recordType}&pagetype=entityrecord&id=${contact.recordId}`
        : null;

      crm = {
        type: contact.recordType,
        id: contact.recordId,
        name: contact.recordName,
        parentName: contact.parentName,
        email,
        phones,
        recentActivities: acts,
        openOpportunities: openOpps._count,
        openPipelineValue: openOpps._sum.estimatedValue ?? 0,
        dynamicsUrl,
      };
    }

    // Recent call timeline for this counterparty — scan the in-memory cache for
    // up to 5 prior calls with the same E.164 number (excluding the current
    // call). Cheap because the cache caps at a few thousand records per org.
    const e164 = toE164(counterpartyNumber);
    let recentCalls: Array<{
      id: string;
      startTime: string;
      direction: "Inbound" | "Outbound";
      durationSec: number;
      repName: string | null;
      result: string;
      hasRecording: boolean;
    }> = [];
    if (e164) {
      const all = getOrgRawCalls(req.orgId!);
      const matches = all.filter((r) => {
        if (r.id === record.id) return false;
        const num =
          r.direction === "Outbound" ? r.to?.phoneNumber : r.from?.phoneNumber;
        return num && toE164(num) === e164;
      });
      matches.sort((a, b) => b.startTime.localeCompare(a.startTime));
      recentCalls = matches.slice(0, 5).map((r) => {
        const repName =
          r.direction === "Outbound"
            ? r.from?.name ?? null
            : r.to?.name ?? null;
        return {
          id: r.id,
          startTime: r.startTime,
          direction: r.direction,
          durationSec: r.duration ?? 0,
          repName,
          result: r.result,
          hasRecording:
            !!r.recording?.id ||
            (r.legs?.some((l) => !!l.recording?.id) ?? false),
        };
      });
    }

    res.json({ call: record, crm, recentCalls });
  } catch (err) {
    next(err);
  }
});

/**
 * Recording proxy. The browser's <audio> element issues Range requests
 * aggressively (one per seek + an initial probe), so we fetch from RC once,
 * buffer the bytes, and serve Range responses locally. RC's media CDN has
 * multi-second TTFB which would otherwise stall every probe.
 */
callsRouter.get(
  "/recordings/:recordingId",
  readLimiter,
  requireOrg,
  async (req, res, next) => {
    try {
      const recordingId = recordingIdSchema.parse(req.params.recordingId);
      const orgId = req.orgId!;

      // Authz: recordingId must map to a call we've cached for this org. The
      // RC cache TTL bounds how far back we can play recordings, which matches
      // the dashboard's window anyway.
      if (!orgOwnsRecording(orgId, recordingId)) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const cacheKey = audioCacheKey(orgId, recordingId);
      let cached = audioCache.get(cacheKey);
      if (!cached) {
        const client = await getOrgRcClient(orgId);
        if (!client) {
          res.status(404).json({ error: "no_integration" });
          return;
        }
        // 90s timeout: a long sales call can produce ~30 MB of MP3. RC's
        // recording CDN has multi-second TTFB and we consume the full body
        // here. 30s (the default) was tripping on >15-min recordings under
        // average bandwidth.
        const upstream = await client.authenticatedFetch(
          `/restapi/v1.0/account/~/recording/${recordingId}/content`,
          { accept: "audio/*, */*;q=0.9", timeoutMs: 90_000 },
        );
        if (!upstream.body) {
          res.status(502).end();
          return;
        }
        const contentType = upstream.headers.get("content-type") ?? "audio/mpeg";
        const bytes = Buffer.from(await upstream.arrayBuffer());
        cached = { bytes, contentType, fetchedAt: Date.now() };
        audioCache.set(cacheKey, cached);
        pruneAudioCache();
      }

      const total = cached.bytes.length;
      const rangeHeader = req.headers.range;
      res.setHeader("Content-Type", cached.contentType);
      res.setHeader("Accept-Ranges", "bytes");
      // Recordings are sensitive PII (call content). No persistent caching
      // anywhere — not in the browser, not in any intermediate proxy. The
      // in-process LRU above is the only cache layer, and it sits behind auth.
      res.setHeader("Cache-Control", "no-store, max-age=0");

      if (rangeHeader) {
        const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
        if (match) {
          const startStr = match[1] ?? "";
          const endStr = match[2] ?? "";
          const start = startStr === "" ? Math.max(0, total - Number(endStr || 0)) : Number(startStr);
          const end = endStr === "" || startStr === "" ? total - 1 : Math.min(Number(endStr), total - 1);
          if (Number.isNaN(start) || Number.isNaN(end) || start > end || start < 0 || end >= total) {
            res.status(416).setHeader("Content-Range", `bytes */${total}`);
            res.end();
            return;
          }
          const chunk = cached.bytes.subarray(start, end + 1);
          res.status(206);
          res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
          res.setHeader("Content-Length", String(chunk.length));
          res.end(chunk);
          return;
        }
      }

      res.setHeader("Content-Length", String(total));
      res.end(cached.bytes);
    } catch (err) {
      logger.error({ err, orgId: req.orgId }, "recording_proxy_failed");
      next(err);
    }
  },
);
