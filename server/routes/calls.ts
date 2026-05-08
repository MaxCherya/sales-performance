import { Router } from "express";
import { z } from "zod";
import { getRawCall } from "../cache.js";
import { getOrgRcClient } from "../poller.js";
import { logger } from "../logger.js";
import { readLimiter } from "../security.js";
import { requireOrg } from "../tenant.js";

// Per-org LRU-ish cache of recording bytes, keyed by recordingId. RC's media
// CDN is slow (multi-second TTFB) and the audio element will issue several
// Range requests for a single playback. Buffering once means the user clicks
// play and it actually plays.
interface CachedAudio {
  bytes: Buffer;
  contentType: string;
  fetchedAt: number;
}
const audioCache = new Map<string, CachedAudio>();
const AUDIO_CACHE_TTL_MS = 30 * 60_000;
const AUDIO_CACHE_MAX_ENTRIES = 50;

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

export const callsRouter: Router = Router();

const callIdSchema = z.string().min(1).max(80).regex(/^[\w.-]+$/);
const recordingIdSchema = z.string().min(1).max(80).regex(/^[\w.-]+$/);

// Full call detail (cached raw record).
callsRouter.get("/:id", readLimiter, requireOrg, async (req, res, next) => {
  try {
    const id = callIdSchema.parse(req.params.id);
    const record = getRawCall(req.orgId!, id);
    if (!record) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    res.json({ call: record });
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

      let cached = audioCache.get(recordingId);
      if (!cached) {
        const client = await getOrgRcClient(req.orgId!);
        if (!client) {
          res.status(404).json({ error: "no_integration" });
          return;
        }
        const upstream = await client.authenticatedFetch(
          `/restapi/v1.0/account/~/recording/${recordingId}/content`,
          { accept: "audio/*, */*;q=0.9" },
        );
        if (!upstream.body) {
          res.status(502).end();
          return;
        }
        const contentType = upstream.headers.get("content-type") ?? "audio/mpeg";
        const bytes = Buffer.from(await upstream.arrayBuffer());
        cached = { bytes, contentType, fetchedAt: Date.now() };
        audioCache.set(recordingId, cached);
        pruneAudioCache();
      }

      const total = cached.bytes.length;
      const rangeHeader = req.headers.range;
      res.setHeader("Content-Type", cached.contentType);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", "private, max-age=600");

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
