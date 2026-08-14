import type { AggregatedStats, GroupDoc, HealthInfo, TimeRange } from "./types";

export interface IntegrationRow {
  id: string;
  provider: "RINGCENTRAL" | "MICROSOFT";
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectRingCentralInput {
  clientId: string;
  clientSecret: string;
  jwt: string;
  server: string;
}

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (res.status === 401) {
    // Session expired. Fire a window event so the QueryClient can invalidate
    // ["me"] — AuthGate then flips back to the sign-in screen instead of
    // showing the user a wall of "API 401" toasts on every refetch.
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("session-expired"));
    }
    throw new Error("session_expired");
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

const FETCH_DEFAULTS: RequestInit = { cache: "no-store", credentials: "include" };

export async function fetchStats(
  range: TimeRange,
  customStart?: string | null,
  customEnd?: string | null,
): Promise<AggregatedStats> {
  const params = new URLSearchParams({ range });
  if (range === "custom" && customStart && customEnd) {
    params.set("start", customStart);
    params.set("end", customEnd);
  }
  const res = await fetch(`/api/stats?${params.toString()}`, FETCH_DEFAULTS);
  return jsonOrThrow<AggregatedStats>(res);
}

export async function fetchHealth(): Promise<HealthInfo> {
  const res = await fetch(`/api/health`, FETCH_DEFAULTS);
  return jsonOrThrow<HealthInfo>(res);
}

export async function fetchGroups(): Promise<GroupDoc> {
  const res = await fetch(`/api/groups`, FETCH_DEFAULTS);
  return jsonOrThrow<GroupDoc>(res);
}

export async function saveGroups(doc: GroupDoc): Promise<GroupDoc> {
  const res = await fetch(`/api/groups`, {
    ...FETCH_DEFAULTS,
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(doc),
  });
  return jsonOrThrow<GroupDoc>(res);
}

export async function listIntegrations(): Promise<{ integrations: IntegrationRow[] }> {
  const res = await fetch(`/api/integrations`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export async function connectRingCentral(
  input: ConnectRingCentralInput,
): Promise<{ id: string; provider: string; status: string }> {
  const res = await fetch(`/api/integrations/ringcentral`, {
    ...FETCH_DEFAULTS,
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || body.error || `API ${res.status}`);
  }
  return res.json();
}

export async function disconnectRingCentral(): Promise<void> {
  const res = await fetch(`/api/integrations/ringcentral`, {
    ...FETCH_DEFAULTS,
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
}

// ─── team ────────────────────────────────────────────────────────────────────

export interface TeamMember {
  id: string;
  role: "owner" | "admin" | "member";
  createdAt: string;
  userId: string;
  user: { id: string; name: string; email: string; image: string | null; createdAt: string };
}

export interface TeamInvitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  inviter: { name: string; email: string } | null;
}

export async function listTeam(): Promise<{ members: TeamMember[]; invitations: TeamInvitation[] }> {
  const res = await fetch(`/api/team/members`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export async function inviteMember(input: {
  email: string;
  role: "admin" | "member";
}): Promise<TeamInvitation> {
  const res = await fetch(`/api/team/invitations`, {
    ...FETCH_DEFAULTS,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `API ${res.status}`);
  }
  return res.json();
}

export async function revokeInvitation(id: string): Promise<void> {
  const res = await fetch(`/api/team/invitations/${id}`, {
    ...FETCH_DEFAULTS,
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
}

export interface InvitationLookup {
  id: string;
  email: string;
  role: "owner" | "admin" | "member";
  status: "pending" | "accepted" | "canceled";
  expiresAt: string;
  organizationName: string;
  inviter: { name: string; email: string } | null;
}

export async function fetchInvitationLookup(
  id: string,
): Promise<InvitationLookup> {
  const res = await fetch(`/api/team/invitations/${id}/lookup`, FETCH_DEFAULTS);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `API ${res.status}`);
  }
  return res.json();
}

export async function acceptInvitation(
  id: string,
): Promise<{ ok: true; organizationId: string }> {
  const res = await fetch(`/api/team/invitations/${id}/accept`, {
    ...FETCH_DEFAULTS,
    method: "POST",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `API ${res.status}`);
  }
  return res.json();
}

export async function changeMemberRole(
  id: string,
  role: "owner" | "admin" | "member",
): Promise<void> {
  const res = await fetch(`/api/team/members/${id}`, {
    ...FETCH_DEFAULTS,
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `API ${res.status}`);
  }
}

export async function removeMember(id: string): Promise<void> {
  const res = await fetch(`/api/team/members/${id}`, {
    ...FETCH_DEFAULTS,
    method: "DELETE",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `API ${res.status}`);
  }
}

// ─── TV tokens ───────────────────────────────────────────────────────────────

export interface TvTokenRow {
  id: string;
  name: string;
  token: string;
  groupIds: string[];
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  createdBy: { name: string; email: string } | null;
}

export async function listTvTokens(): Promise<{ tokens: TvTokenRow[] }> {
  const res = await fetch(`/api/tv/tokens`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export async function createTvToken(input: {
  name: string;
  expiresInDays?: number;
  groupIds?: string[];
}): Promise<TvTokenRow> {
  const res = await fetch(`/api/tv/tokens`, {
    ...FETCH_DEFAULTS,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

export async function revokeTvToken(id: string): Promise<void> {
  const res = await fetch(`/api/tv/tokens/${id}`, {
    ...FETCH_DEFAULTS,
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
}

export async function fetchTvData(
  token: string,
  range: TimeRange,
): Promise<AggregatedStats & { tokenName: string; scopedGroups: string[]; cacheAgeMs?: number }> {
  const res = await fetch(`/api/tv/data?token=${encodeURIComponent(token)}&range=${range}`, {
    cache: "no-store",
  });
  return jsonOrThrow(res);
}

// ─── call detail ─────────────────────────────────────────────────────────────

export interface CallDetail {
  id: string;
  sessionId?: string;
  startTime: string;
  duration: number;
  type: string;
  direction: "Inbound" | "Outbound";
  result: string;
  from?: { phoneNumber?: string; name?: string; extensionNumber?: string };
  to?: { phoneNumber?: string; name?: string; extensionNumber?: string };
  legs?: Array<{
    startTime: string;
    duration: number;
    direction: "Inbound" | "Outbound";
    result: string;
    from?: { phoneNumber?: string; name?: string; extensionNumber?: string };
    to?: { phoneNumber?: string; name?: string; extensionNumber?: string };
    extension?: { id: string };
    recording?: { id: string; type: string; contentUri?: string };
  }>;
  recording?: { id: string; type: string; contentUri?: string };
}

export interface CallCrmDetail {
  type: "contact" | "account";
  id: string;
  name: string | null;
  parentName: string | null;
  email: string | null;
  phones: string[];
  recentActivities: number;
  openOpportunities: number;
  openPipelineValue: number;
  dynamicsUrl: string | null;
}

export interface CoverageRep {
  dynamicsSystemUserId: string;
  name: string;
  email: string | null;
  bookSize: number;
  touchedInWindow: number;
  coverage: number;
  untouchedAccounts: { id: string; name: string | null }[];
}

export interface CoverageReport {
  range: string;
  windowStart: string;
  windowEnd: string;
  reps: CoverageRep[];
  team: { bookSize: number; touched: number; coverage: number };
  note?: string;
}

export async function fetchCoverage(
  range: TimeRange,
  customStart?: string | null,
  customEnd?: string | null,
): Promise<CoverageReport> {
  const params = new URLSearchParams({ range });
  if (range === "custom" && customStart && customEnd) {
    params.set("start", customStart);
    params.set("end", customEnd);
  }
  const res = await fetch(`/api/coverage?${params.toString()}`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export interface RecentCallEntry {
  id: string;
  startTime: string;
  direction: "Inbound" | "Outbound";
  durationSec: number;
  repName: string | null;
  result: string;
  hasRecording: boolean;
}

export async function fetchCallDetail(
  id: string,
): Promise<{
  call: CallDetail;
  crm: CallCrmDetail | null;
  recentCalls: RecentCallEntry[];
}> {
  const res = await fetch(`/api/calls/${encodeURIComponent(id)}`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export function recordingUrl(recordingId: string): string {
  return `/api/calls/recordings/${encodeURIComponent(recordingId)}`;
}

// ─── KPIs (new dashboard) ────────────────────────────────────────────────────

export interface KpiTotals {
  calls: number;
  callTalkSec: number;
  meetings: number;              // attended
  meetingsScheduled: number;     // on calendar (not declined)
  meetingMin: number;            // attended minutes
  meetingMinScheduled: number;   // scheduled minutes
  connectRate: number;
  repsActive: number;
}

export interface KpiRep {
  extId: string;
  msObjectId: string | null;
  name: string;
  initials: string;
  calls: number;
  callTalkSec: number;
  meetings: number;              // attended count
  meetingsScheduled: number;
  meetingMin: number;
  meetingMinScheduled: number;
  attendanceRate: number;
  connectRate: number;
}

export interface KpiDataQuality {
  rcTokenValid: boolean;
  rcRawCallsCount: number;
  rcCallCacheAgeMs: number | null;
  meetingsWithAttendance: number;
  meetingsTotal: number;
  attendanceCoveragePct: number;
}

export interface GroupKpiResponse {
  group: { id: string; name: string; color: string; memberCount: number };
  range: string;
  windowStart: string;
  windowEnd: string;
  totals: KpiTotals;
  leaderboard: KpiRep[];
  meetingMinBenchmarkPerRep: number;
  dataQuality: KpiDataQuality;
}

export async function fetchGroupKpis(
  groupId: string,
  range: TimeRange,
  customStart?: string,
  customEnd?: string,
): Promise<GroupKpiResponse> {
  const params = new URLSearchParams({ group: groupId, range });
  if (range === "custom" && customStart && customEnd) {
    params.set("start", customStart);
    params.set("end", customEnd);
  }
  const res = await fetch(`/api/kpis?${params.toString()}`, FETCH_DEFAULTS);
  return jsonOrThrow<GroupKpiResponse>(res);
}

export interface LiveMeeting {
  subject: string | null;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  attendeeCount: number;
  inMeeting: string[];
  elapsedMin: number;
  remainingMin: number;
}

export async function fetchLiveMeetings(
  groupId: string,
): Promise<{ liveMeetings: LiveMeeting[] }> {
  const params = new URLSearchParams({ group: groupId });
  const res = await fetch(`/api/kpis/live?${params.toString()}`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export interface KpiSeriesResponse {
  days: string[]; // YYYY-MM-DD, oldest → newest
  reps: Array<{ extId: string; name: string; series: number[] }>;
}

export async function fetchKpiSeries(
  groupId: string,
  metric: "calls" | "meetings",
  days = 7,
): Promise<KpiSeriesResponse> {
  const params = new URLSearchParams({
    group: groupId,
    metric,
    days: String(days),
  });
  const res = await fetch(`/api/kpis/series?${params.toString()}`, FETCH_DEFAULTS);
  return jsonOrThrow<KpiSeriesResponse>(res);
}

// ─── meetings ────────────────────────────────────────────────────────────────

export interface MeetingListAttendee {
  name: string | null;
  email: string | null;
  type: string;
}

export interface MeetingListItem {
  id: string;
  organizerObjectId: string;
  organizerUpn: string;
  graphEventId: string;
  subject: string | null;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  attendeeCount: number;
  attendees: MeetingListAttendee[];
  hasJoinUrl: boolean;
  iCalUId: string | null;
  occurrenceCount: number;
}

export interface MeetingListResponse {
  windowStart: string;
  windowEnd: string;
  meetings: MeetingListItem[];
}

export interface MeetingSummaryResponse {
  range: string;
  windowStart: string;
  windowEnd: string;
  totals: { count: number; durationMinutes: number };
  organizers: Array<{
    organizerObjectId: string;
    organizerUpn: string;
    displayName: string;
    count: number;
    durationMinutes: number;
  }>;
}

export interface MeetingAttendee {
  name: string | null;
  email: string | null;
  type: string;
  isInternal: boolean;
  crm: {
    kind: "contact" | "lead";
    name: string | null;
    parentName: string | null;
    dynamicsUrl: string | null;
  } | null;
}

export interface MeetingDetailResponse {
  meeting: MeetingListItem;
  attendees: MeetingAttendee[];
  transcriptsEnabled: boolean;
}

export interface MeetingTranscriptsResponse {
  onlineMeetingId: string;
  transcripts: { id: string; createdDateTime: string }[];
  recordings: { id: string; createdDateTime: string }[];
}

export async function fetchMeetings(input: {
  range?: TimeRange;
  start?: string;
  end?: string;
  organizerObjectId?: string;
  organizerUpn?: string;
  limit?: number;
}): Promise<MeetingListResponse> {
  const params = new URLSearchParams();
  if (input.range) params.set("range", input.range);
  if (input.start) params.set("start", input.start);
  if (input.end) params.set("end", input.end);
  if (input.organizerObjectId)
    params.set("organizerObjectId", input.organizerObjectId);
  if (input.organizerUpn) params.set("organizerUpn", input.organizerUpn);
  if (input.limit) params.set("limit", String(input.limit));
  const res = await fetch(`/api/meetings?${params.toString()}`, FETCH_DEFAULTS);
  return jsonOrThrow<MeetingListResponse>(res);
}

export async function fetchMeetingSummary(
  range: TimeRange,
  customStart?: string | null,
  customEnd?: string | null,
): Promise<MeetingSummaryResponse> {
  const params = new URLSearchParams({ range });
  if (range === "custom" && customStart && customEnd) {
    params.set("start", customStart);
    params.set("end", customEnd);
  }
  const res = await fetch(
    `/api/meetings/summary?${params.toString()}`,
    FETCH_DEFAULTS,
  );
  return jsonOrThrow<MeetingSummaryResponse>(res);
}

export async function fetchMeetingDetail(
  id: string,
): Promise<MeetingDetailResponse> {
  const res = await fetch(
    `/api/meetings/${encodeURIComponent(id)}`,
    FETCH_DEFAULTS,
  );
  return jsonOrThrow<MeetingDetailResponse>(res);
}

export async function fetchMeetingTranscripts(
  id: string,
): Promise<MeetingTranscriptsResponse> {
  const res = await fetch(
    `/api/meetings/${encodeURIComponent(id)}/transcripts`,
    FETCH_DEFAULTS,
  );
  return jsonOrThrow<MeetingTranscriptsResponse>(res);
}

export function meetingTranscriptContentUrl(
  meetingId: string,
  transcriptId: string,
): string {
  return `/api/meetings/${encodeURIComponent(meetingId)}/transcripts/${encodeURIComponent(transcriptId)}`;
}

// ─── org ─────────────────────────────────────────────────────────────────────

export interface OrgInfo {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  currency: string;
  createdAt: string;
  _count: { members: number; invitations: number };
}

export async function fetchOrg(): Promise<{ org: OrgInfo }> {
  const res = await fetch(`/api/org`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export async function updateOrg(input: {
  name?: string;
  slug?: string;
  logo?: string | null;
  currency?: string;
}): Promise<{
  org: { id: string; name: string; slug: string; logo: string | null; currency: string };
}> {
  const res = await fetch(`/api/org`, {
    ...FETCH_DEFAULTS,
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `API ${res.status}`);
  }
  return res.json();
}

// ─── microsoft 365 + dynamics ────────────────────────────────────────────────

export interface ConnectMicrosoftInput {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  dynamicsUrl: string;
}

export interface MicrosoftStatus {
  integration: {
    id: string;
    status: "CONNECTED" | "DISCONNECTED" | "ERROR";
    lastSyncedAt: string | null;
    lastError: string | null;
    metadata: Record<string, unknown> & {
      lastSync?: Record<string, string>;
      dynamicsUrl?: string;
    };
    createdAt: string;
    updatedAt: string;
  } | null;
  counts: {
    microsoftUsers: number;
    meetings: number;
    emailDays: number;
    dynamicsActivities: number;
    dynamicsOpportunities: number;
    dynamicsContacts: number;
    dynamicsAccounts: number;
    dynamicsSystemUsers: number;
    phoneIndexEntries: number;
  };
}

export async function fetchMicrosoftStatus(): Promise<MicrosoftStatus> {
  const res = await fetch(`/api/integrations/microsoft/status`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export async function connectMicrosoft(
  input: ConnectMicrosoftInput,
): Promise<{ id: string; provider: string; status: string }> {
  const res = await fetch(`/api/integrations/microsoft`, {
    ...FETCH_DEFAULTS,
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || body.error || `API ${res.status}`);
  }
  return res.json();
}

export async function disconnectMicrosoft(): Promise<void> {
  const res = await fetch(`/api/integrations/microsoft`, {
    ...FETCH_DEFAULTS,
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
}

export async function triggerMicrosoftSync(): Promise<void> {
  const res = await fetch(`/api/integrations/microsoft/sync-now`, {
    ...FETCH_DEFAULTS,
    method: "POST",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
}

// ─── rep mapping ─────────────────────────────────────────────────────────────

export interface RepMappingRow {
  id: string;
  displayName: string;
  email: string | null;
  rcExtId: string | null;
  msObjectId: string | null;
  msObjectIdAliases: string[];
  retiredRcExtIds: string[];
  dynamicsSystemUserId: string | null;
  autoMatched: boolean;
}

export interface MappingPickerData {
  mappings: RepMappingRow[];
  rcReps: { extId: string; name: string; email: string | null }[];
  msUsers: { msObjectId: string; upn: string; mail: string | null; displayName: string }[];
  dynUsers: { dynamicsSystemUserId: string; fullName: string | null; email: string | null }[];
}

export async function fetchRepMapping(): Promise<MappingPickerData> {
  const res = await fetch(`/api/rep-mapping`, FETCH_DEFAULTS);
  return jsonOrThrow(res);
}

export async function updateRepMapping(
  id: string,
  patch: Partial<{
    displayName: string;
    rcExtId: string | null;
    msObjectId: string | null;
    msObjectIdAliases: string[];
    retiredRcExtIds: string[];
    dynamicsSystemUserId: string | null;
  }>,
): Promise<{ mapping: RepMappingRow }> {
  const res = await fetch(`/api/rep-mapping/${id}`, {
    ...FETCH_DEFAULTS,
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `API ${res.status}`);
  }
  return res.json();
}

export async function deleteRepMapping(id: string): Promise<void> {
  const res = await fetch(`/api/rep-mapping/${id}`, {
    ...FETCH_DEFAULTS,
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
}

export async function autoRematchReps(): Promise<{
  matched: number;
  unmatchedRc: number;
  unmatchedMs: number;
  unmatchedDyn: number;
}> {
  const res = await fetch(`/api/rep-mapping/auto-rematch`, {
    ...FETCH_DEFAULTS,
    method: "POST",
  });
  return jsonOrThrow(res);
}
