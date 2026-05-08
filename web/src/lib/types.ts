export type CallDirection = "Inbound" | "Outbound";

export interface RepStats {
  extId: string;
  name: string;
  initials: string;
  outboundTotal: number;
  outboundConnected: number;
  inboundTotal: number;
  inboundAnswered: number;
  missed: number;
  totalTalkSec: number;
  avgDurationSec: number;
  connectRate: number;
  lastCallAt: string | null;
}

export interface CallItem {
  id: string;
  startTime: string;
  direction: CallDirection;
  result: string;
  durationSec: number;
  extId: string | null;
  repName: string;
  repInitials: string;
  counterpartyName: string;
  counterpartyNumber: string;
  missed: boolean;
  connected: boolean;
  hasRecording: boolean;
}

export type TimeRange =
  | "today"
  | "yesterday"
  | "week"
  | "month"
  | "thisMonth"
  | "lastMonth";

export const RANGE_LABELS: Record<TimeRange, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Last 7 days",
  month: "Last 30 days",
  thisMonth: "This month",
  lastMonth: "Last month",
};

export const RANGE_ORDER: TimeRange[] = [
  "today",
  "yesterday",
  "week",
  "month",
  "thisMonth",
  "lastMonth",
];

export const LIVE_RANGES: ReadonlySet<TimeRange> = new Set(["today", "week"]);

export interface AggregatedStats {
  range: TimeRange;
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  cacheAgeMs?: number;
  totals: {
    calls: number;
    outbound: number;
    inbound: number;
    missed: number;
    totalTalkSec: number;
    avgDurationSec: number;
    connectRate: number;
    activeReps: number;
  };
  reps: RepStats[];
  hourly: { hour: number; outbound: number; inbound: number; missed: number }[];
  calls: CallItem[];
}

export type GroupColor =
  | "emerald"
  | "violet"
  | "amber"
  | "sky"
  | "rose"
  | "teal";

export interface Group {
  id: string;
  name: string;
  color: GroupColor;
  memberExtIds: string[];
}

export interface GroupDoc {
  version: 1;
  updatedAt: string;
  groups: Group[];
}

export interface HealthInfo {
  ok: boolean;
  tokenValid: boolean;
  cacheAgeMs: Partial<Record<TimeRange, number | null>>;
  errorCount: number;
  lastError: string | null;
  lastErrorAt: string | null;
}
