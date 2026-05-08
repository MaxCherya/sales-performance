import type {
  AggregatedStats,
  CallItem,
  RcCallRecord,
  RcExtension,
  RepStats,
  TimeRange,
} from "./types.js";

const MAX_CALLS_IN_RESPONSE = 1000;

interface RepBucket {
  extId: string;
  name: string;
  outboundTotal: number;
  outboundConnected: number;
  inboundTotal: number;
  inboundAnswered: number;
  missed: number;
  totalTalkSec: number;
  connectedCount: number;
  lastCallAt: string | null;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "??";
  if (parts.length === 1) return (parts[0]!.slice(0, 2) || "??").toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

function extensionDisplayName(ext: RcExtension): string {
  if (ext.name && ext.name.trim()) return ext.name.trim();
  const fn = ext.contact?.firstName?.trim() ?? "";
  const ln = ext.contact?.lastName?.trim() ?? "";
  const full = `${fn} ${ln}`.trim();
  if (full) return full;
  if (ext.extensionNumber) return `Ext ${ext.extensionNumber}`;
  return `Ext ${ext.id}`;
}

export function buildExtensionMap(extensions: RcExtension[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const ext of extensions) {
    map.set(String(ext.id), extensionDisplayName(ext));
  }
  return map;
}

function pickRepExtensionId(record: RcCallRecord): string | null {
  if (record.extension?.id) return String(record.extension.id);
  if (record.legs && record.legs.length > 0) {
    for (const leg of record.legs) {
      if (leg.extension?.id) return String(leg.extension.id);
    }
  }
  if (record.direction === "Outbound" && record.from?.extensionId) return String(record.from.extensionId);
  if (record.direction === "Inbound" && record.to?.extensionId) return String(record.to.extensionId);
  return null;
}

function counterpartyOf(record: RcCallRecord): { name: string; number: string } {
  const party = record.direction === "Outbound" ? record.to : record.from;
  return {
    name: party?.name?.trim() || "",
    number: party?.phoneNumber || party?.extensionNumber || "",
  };
}

function isMissed(record: RcCallRecord): boolean {
  if (record.direction !== "Inbound") return false;
  if (record.duration > 0) return false;
  const r = record.result.toLowerCase();
  return (
    r.includes("miss") ||
    r.includes("voicemail") ||
    r.includes("abandon") ||
    r.includes("declined") ||
    r.includes("no answer")
  );
}

function isConnected(record: RcCallRecord): boolean {
  return record.duration > 0;
}

function hasRecording(record: RcCallRecord): boolean {
  // Recording metadata can sit on the top-level record OR on individual legs
  // depending on RC's response shape. Either signals the audio is fetchable.
  if (record.recording?.id) return true;
  if (record.legs) {
    for (const leg of record.legs) {
      if (leg.recording?.id) return true;
    }
  }
  return false;
}

export function aggregate(
  range: TimeRange,
  records: RcCallRecord[],
  extMap: Map<string, string>,
  windowStart: Date,
  windowEnd: Date,
  includeHourly: boolean,
): AggregatedStats {
  const buckets = new Map<string, RepBucket>();
  const hourly = Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    outbound: 0,
    inbound: 0,
    missed: 0,
  }));

  let totals = {
    calls: 0,
    outbound: 0,
    inbound: 0,
    missed: 0,
    totalTalkSec: 0,
    connectedCount: 0,
  };

  const sortedByTime = [...records].sort((a, b) => b.startTime.localeCompare(a.startTime));

  for (const rec of sortedByTime) {
    const extId = pickRepExtensionId(rec);
    if (!extId) continue;

    const repName = extMap.get(extId) ?? `Ext ${extId}`;
    let bucket = buckets.get(extId);
    if (!bucket) {
      bucket = {
        extId,
        name: repName,
        outboundTotal: 0,
        outboundConnected: 0,
        inboundTotal: 0,
        inboundAnswered: 0,
        missed: 0,
        totalTalkSec: 0,
        connectedCount: 0,
        lastCallAt: null,
      };
      buckets.set(extId, bucket);
    }

    const connected = isConnected(rec);
    const missed = isMissed(rec);

    if (rec.direction === "Outbound") {
      bucket.outboundTotal += 1;
      totals.outbound += 1;
      if (connected) bucket.outboundConnected += 1;
      if (includeHourly) hourly[new Date(rec.startTime).getHours()]!.outbound += 1;
    } else {
      bucket.inboundTotal += 1;
      totals.inbound += 1;
      if (connected) bucket.inboundAnswered += 1;
      if (missed) {
        bucket.missed += 1;
        totals.missed += 1;
        if (includeHourly) hourly[new Date(rec.startTime).getHours()]!.missed += 1;
      } else if (includeHourly) {
        hourly[new Date(rec.startTime).getHours()]!.inbound += 1;
      }
    }

    if (connected) {
      bucket.totalTalkSec += rec.duration;
      bucket.connectedCount += 1;
      totals.totalTalkSec += rec.duration;
      totals.connectedCount += 1;
    }

    totals.calls += 1;
    if (!bucket.lastCallAt || rec.startTime > bucket.lastCallAt) {
      bucket.lastCallAt = rec.startTime;
    }
  }

  const reps: RepStats[] = Array.from(buckets.values())
    .map((b) => {
      const totalAttempts = b.outboundTotal + b.inboundTotal;
      const connectRate = totalAttempts === 0 ? 0 : b.connectedCount / totalAttempts;
      const avgDurationSec = b.connectedCount === 0 ? 0 : Math.round(b.totalTalkSec / b.connectedCount);
      return {
        extId: b.extId,
        name: b.name,
        initials: initials(b.name),
        outboundTotal: b.outboundTotal,
        outboundConnected: b.outboundConnected,
        inboundTotal: b.inboundTotal,
        inboundAnswered: b.inboundAnswered,
        missed: b.missed,
        totalTalkSec: b.totalTalkSec,
        avgDurationSec,
        connectRate,
        lastCallAt: b.lastCallAt,
      };
    })
    .sort(
      (a, b) =>
        b.outboundTotal + b.inboundTotal - (a.outboundTotal + a.inboundTotal) ||
        b.totalTalkSec - a.totalTalkSec,
    );

  const totalAttempts = totals.outbound + totals.inbound;
  const overallConnectRate = totalAttempts === 0 ? 0 : totals.connectedCount / totalAttempts;
  const overallAvgDurationSec =
    totals.connectedCount === 0 ? 0 : Math.round(totals.totalTalkSec / totals.connectedCount);

  const calls: CallItem[] = sortedByTime.slice(0, MAX_CALLS_IN_RESPONSE).map((rec) => {
    const extId = pickRepExtensionId(rec);
    const repName = extId ? extMap.get(extId) ?? `Ext ${extId}` : "Unattributed";
    const cp = counterpartyOf(rec);
    return {
      id: rec.id,
      startTime: rec.startTime,
      direction: rec.direction,
      result: rec.result,
      durationSec: rec.duration,
      extId: extId,
      repName,
      repInitials: initials(repName),
      counterpartyName: cp.name || cp.number || "Unknown",
      counterpartyNumber: cp.number,
      missed: isMissed(rec),
      connected: isConnected(rec),
      hasRecording: hasRecording(rec),
    };
  });

  return {
    range,
    generatedAt: new Date().toISOString(),
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
    totals: {
      calls: totals.calls,
      outbound: totals.outbound,
      inbound: totals.inbound,
      missed: totals.missed,
      totalTalkSec: totals.totalTalkSec,
      avgDurationSec: overallAvgDurationSec,
      connectRate: overallConnectRate,
      activeReps: reps.length,
    },
    reps,
    hourly: includeHourly ? hourly : [],
    calls,
  };
}
