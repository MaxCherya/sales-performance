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
  meetings?: { count: number; totalMinutes: number };
  email?: { sent: number; received: number };
  dynamics?: {
    activities: { phonecall: number; email: number; appointment: number; task: number };
    opportunities: {
      open: number;
      won: number;
      lost: number;
      openValue: number;
      wonValue: number;
    };
  };
}

export interface CallContact {
  type: "contact" | "account";
  id: string;
  name: string | null;
  parentName: string | null;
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
  contact?: CallContact | null;
}

export type TimeRange =
  | "today"
  | "yesterday"
  | "week"       // rolling 7d
  | "month"      // rolling 30d
  | "quarter"    // rolling 90d
  | "thisMonth"
  | "lastMonth"
  | "thisYear"
  | "lastYear"
  | "custom";

export const RANGE_LABELS: Record<TimeRange, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Last 7 days",
  month: "Last 30 days",
  quarter: "Last 90 days",
  thisMonth: "This month",
  lastMonth: "Last month",
  thisYear: "This year",
  lastYear: "Last year",
  custom: "Custom range",
};

/** Fixed presets shown in the dropdown. "custom" gets its own entry point. */
export const RANGE_ORDER: Exclude<TimeRange, "custom">[] = [
  "today",
  "yesterday",
  "week",
  "month",
  "quarter",
  "thisMonth",
  "lastMonth",
  "thisYear",
  "lastYear",
];

export const LIVE_RANGES: ReadonlySet<TimeRange> = new Set(["today", "week"]);

export interface PipelineSummary {
  openCount: number;
  wonCount: number;
  lostCount: number;
  openValue: number;
  wonValue: number;
  winRate: number;
  topOpen: {
    id: string;
    name: string;
    estimatedValue: number;
    ownerName: string | null;
    customerName: string | null;
  }[];
}

export interface AggregatedStats {
  range: TimeRange;
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  cacheAgeMs?: number;
  stale?: boolean;
  totals: {
    calls: number;
    outbound: number;
    inbound: number;
    missed: number;
    totalTalkSec: number;
    avgDurationSec: number;
    connectRate: number;
    activeReps: number;
    meetings?: { count: number; totalMinutes: number };
    email?: { sent: number; received: number };
    dynamics?: {
      activities: number;
      activityBreakdown: {
        phonecall: number;
        email: number;
        appointment: number;
        task: number;
      };
      opportunitiesOpen: number;
      opportunitiesWon: number;
      opportunitiesLost: number;
      openValue: number;
      wonValue: number;
    };
  };
  reps: RepStats[];
  hourly: { hour: number; outbound: number; inbound: number; missed: number }[];
  calls: CallItem[];
  pipeline?: PipelineSummary;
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
