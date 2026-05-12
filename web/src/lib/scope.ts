import type { AggregatedStats, CallItem, RepStats } from "./types";

export function scopeStats(
  stats: AggregatedStats,
  selectedIds: Set<string>,
): AggregatedStats {
  if (selectedIds.size === 0) return stats;

  const reps: RepStats[] = stats.reps.filter((r) => selectedIds.has(r.extId));
  const calls: CallItem[] = stats.calls.filter(
    (c) => c.extId !== null && selectedIds.has(c.extId),
  );

  let outbound = 0;
  let inbound = 0;
  let missed = 0;
  let totalTalkSec = 0;
  let connected = 0;
  let mtgCount = 0;
  let mtgMin = 0;
  let mailSent = 0;
  let mailRecv = 0;
  let acts = 0;
  let actsPhonecall = 0;
  let actsEmail = 0;
  let actsAppt = 0;
  let actsTask = 0;
  let oppOpen = 0;
  let oppWon = 0;
  let oppLost = 0;
  let openValue = 0;
  let wonValue = 0;
  let anyMs = false;
  let anyDyn = false;
  for (const r of reps) {
    outbound += r.outboundTotal;
    inbound += r.inboundTotal;
    missed += r.missed;
    totalTalkSec += r.totalTalkSec;
    connected += r.outboundConnected + r.inboundAnswered;
    if (r.meetings) {
      anyMs = true;
      mtgCount += r.meetings.count;
      mtgMin += r.meetings.totalMinutes;
    }
    if (r.email) {
      anyMs = true;
      mailSent += r.email.sent;
      mailRecv += r.email.received;
    }
    if (r.dynamics) {
      anyDyn = true;
      const a = r.dynamics.activities;
      acts += a.phonecall + a.email + a.appointment + a.task;
      actsPhonecall += a.phonecall;
      actsEmail += a.email;
      actsAppt += a.appointment;
      actsTask += a.task;
      const o = r.dynamics.opportunities;
      oppOpen += o.open;
      oppWon += o.won;
      oppLost += o.lost;
      openValue += o.openValue;
      wonValue += o.wonValue;
    }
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
      ...(anyMs && { meetings: { count: mtgCount, totalMinutes: mtgMin } }),
      ...(anyMs && { email: { sent: mailSent, received: mailRecv } }),
      ...(anyDyn && {
        dynamics: {
          activities: acts,
          activityBreakdown: {
            phonecall: actsPhonecall,
            email: actsEmail,
            appointment: actsAppt,
            task: actsTask,
          },
          opportunitiesOpen: oppOpen,
          opportunitiesWon: oppWon,
          opportunitiesLost: oppLost,
          openValue,
          wonValue,
        },
      }),
    },
    reps,
    hourly,
    calls,
  };
}

export interface ExtendedMetrics {
  totalConnected: number;
  medianDurationSec: number | null;
  longestCall: CallItem | null;
  firstCall: CallItem | null;
  lastCall: CallItem | null;
  peakHour: { hour: number; calls: number } | null;
  avgOutboundSec: number | null;
  avgInboundSec: number | null;
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2)
    : sorted[mid]!;
}

export function extendedMetrics(stats: AggregatedStats): ExtendedMetrics {
  const connected = stats.calls.filter((c) => c.connected);
  const outboundConnected = connected.filter((c) => c.direction === "Outbound");
  const inboundConnected = connected.filter((c) => c.direction === "Inbound");

  const longestCall =
    connected.length === 0
      ? null
      : connected.reduce((best, c) => (c.durationSec > best.durationSec ? c : best));

  const sortedAsc = [...stats.calls].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const firstCall = sortedAsc[0] ?? null;
  const lastCall = sortedAsc[sortedAsc.length - 1] ?? null;

  let peakHour: { hour: number; calls: number } | null = null;
  for (const bucket of stats.hourly) {
    const total = bucket.outbound + bucket.inbound + bucket.missed;
    if (peakHour === null || total > peakHour.calls) {
      peakHour = { hour: bucket.hour, calls: total };
    }
  }
  if (peakHour && peakHour.calls === 0) peakHour = null;

  const avgOutboundSec =
    outboundConnected.length === 0
      ? null
      : Math.round(
          outboundConnected.reduce((s, c) => s + c.durationSec, 0) /
            outboundConnected.length,
        );
  const avgInboundSec =
    inboundConnected.length === 0
      ? null
      : Math.round(
          inboundConnected.reduce((s, c) => s + c.durationSec, 0) / inboundConnected.length,
        );

  return {
    totalConnected: connected.length,
    medianDurationSec: median(connected.map((c) => c.durationSec)),
    longestCall,
    firstCall,
    lastCall,
    peakHour,
    avgOutboundSec,
    avgInboundSec,
  };
}
