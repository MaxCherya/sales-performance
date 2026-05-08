import type { AggregatedStats, CallItem, RepStats } from "./types.js";

/**
 * Trim an AggregatedStats payload to only the reps in `extIds`. Recomputes
 * totals, hourly buckets, and call list. Mirrors the frontend's `scopeStats`
 * so the client receives data already filtered (important for share-by-link
 * TV tokens where we must not leak data outside the assigned scope).
 */
export function scopeStats(
  stats: AggregatedStats,
  extIds: Set<string>,
): AggregatedStats {
  if (extIds.size === 0) return stats;

  const reps: RepStats[] = stats.reps.filter((r) => extIds.has(r.extId));
  const calls: CallItem[] = stats.calls.filter(
    (c) => c.extId !== null && extIds.has(c.extId),
  );

  let outbound = 0;
  let inbound = 0;
  let missed = 0;
  let totalTalkSec = 0;
  let connected = 0;
  for (const r of reps) {
    outbound += r.outboundTotal;
    inbound += r.inboundTotal;
    missed += r.missed;
    totalTalkSec += r.totalTalkSec;
    connected += r.outboundConnected + r.inboundAnswered;
  }
  const attempts = outbound + inbound;
  const connectRate = attempts === 0 ? 0 : connected / attempts;
  const avgDurationSec = connected === 0 ? 0 : Math.round(totalTalkSec / connected);

  const hasHourly = stats.hourly.length > 0;
  const hourly = hasHourly
    ? Array.from({ length: 24 }, (_, h) => ({
        hour: h,
        outbound: 0,
        inbound: 0,
        missed: 0,
      }))
    : [];

  if (hasHourly) {
    for (const c of calls) {
      const h = new Date(c.startTime).getHours();
      const bucket = hourly[h];
      if (!bucket) continue;
      if (c.direction === "Outbound") bucket.outbound += 1;
      else if (c.missed) bucket.missed += 1;
      else bucket.inbound += 1;
    }
  }

  return {
    ...stats,
    totals: {
      calls: outbound + inbound,
      outbound,
      inbound,
      missed,
      totalTalkSec,
      avgDurationSec,
      connectRate,
      activeReps: reps.length,
    },
    reps,
    hourly,
    calls,
  };
}
