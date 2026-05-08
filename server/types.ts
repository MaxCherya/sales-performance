export type CallDirection = "Inbound" | "Outbound";

export interface RcParty {
  phoneNumber?: string;
  extensionNumber?: string;
  name?: string;
  extensionId?: string;
}

export interface RcRecording {
  id: string;
  type: string;
  contentUri?: string;
}

export interface RcCallLeg {
  startTime: string;
  duration: number;
  direction: CallDirection;
  result: string;
  from?: RcParty;
  to?: RcParty;
  extension?: { id: string; uri?: string };
  recording?: RcRecording;
}

export interface RcCallRecord {
  id: string;
  sessionId?: string;
  startTime: string;
  duration: number;
  type: string;
  direction: CallDirection;
  action?: string;
  result: string;
  from?: RcParty;
  to?: RcParty;
  extension?: { id: string; uri?: string };
  legs?: RcCallLeg[];
  recording?: RcRecording;
}

export interface RcCallLogResponse {
  records: RcCallRecord[];
  paging: { page: number; perPage: number; totalPages: number; totalElements: number };
  navigation?: { nextPage?: { uri: string } };
}

export interface RcExtension {
  id: number;
  extensionNumber: string;
  name?: string;
  contact?: { firstName?: string; lastName?: string; email?: string };
  status: string;
  type: string;
}

export interface RcExtensionsResponse {
  records: RcExtension[];
  paging: { page: number; perPage: number; totalPages: number; totalElements: number };
  navigation?: { nextPage?: { uri: string } };
}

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

export const ALL_RANGES: TimeRange[] = [
  "today",
  "yesterday",
  "week",
  "month",
  "thisMonth",
  "lastMonth",
];

export interface AggregatedStats {
  range: TimeRange;
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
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
