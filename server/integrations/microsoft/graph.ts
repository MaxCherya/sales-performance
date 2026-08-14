import { logger } from "../../logger.js";
import type { MicrosoftClient } from "./auth.js";

const GRAPH = "https://graph.microsoft.com/v1.0";

export interface GraphUser {
  id: string;
  displayName: string;
  userPrincipalName: string;
  mail: string | null;
  accountEnabled: boolean;
  jobTitle: string | null;
}

export interface GraphMeeting {
  iCalUId: string;
  id: string;
  subject: string | null;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  // Cancelled events are still returned by Graph on calendarView — the
  // organizer or an attendee marked them cancelled but they linger with
  // isCancelled=true. Excluding these prevents counting no-shows.
  isCancelled?: boolean;
  // All-day events (vacation, out-of-office, day-off "trips") shouldn't
  // count as meetings. Graph flags them separately from durationMinutes.
  isAllDay?: boolean;
  // showAs = the attendee's calendar status: "free" | "tentative" | "busy"
  // | "oof" (out of office) | "workingElsewhere". "free" typically means the
  // event is informational only (a personal reminder) — not a meeting.
  showAs?: "free" | "tentative" | "busy" | "oof" | "workingElsewhere" | "unknown";
  isOnlineMeeting: boolean;
  onlineMeetingProvider: string | null;
  // joinWebUrl is needed later to resolve the calendar event to a Graph
  // onlineMeeting record (for transcripts). It's null for non-Teams events.
  onlineMeeting?: { joinUrl?: string | null } | null;
  attendees: {
    emailAddress: { name?: string; address?: string };
    type: string;
    // status.response — how the attendee replied to the invite. Populated by
    // Graph on the ORGANIZER's copy of the event; other users' copies show
    // only their own response. We only ever query via organizer, so this is
    // the full picture.
    status?: {
      response?: "none" | "organizer" | "tentativelyAccepted" | "accepted" | "declined" | "notResponded";
      time?: string;
    };
  }[];
  organizer: { emailAddress: { name?: string; address: string } };
}

export interface DailyEmailCount {
  upn: string;
  date: string; // YYYY-MM-DD
  sent: number;
  received: number;
}

async function pagedGet<T>(
  client: MicrosoftClient,
  initialUrl: string,
  headers: Record<string, string> = {},
): Promise<T[]> {
  const all: T[] = [];
  let url: string | null = initialUrl;
  let safety = 0;
  while (url && safety < 50) {
    safety += 1;
    const res = await client.fetch("graph", url, { headers });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Graph GET ${url} → ${res.status}: ${text.slice(0, 400)}`);
    }
    const body = (await res.json()) as { value: T[]; "@odata.nextLink"?: string };
    all.push(...(body.value ?? []));
    url = body["@odata.nextLink"] ?? null;
  }
  return all;
}

/**
 * All enabled (active) users in the tenant. Disabled accounts are filtered out
 * server-side via $filter so we don't waste local CPU on them.
 */
export async function listEnabledUsers(client: MicrosoftClient): Promise<GraphUser[]> {
  const url =
    `${GRAPH}/users?$filter=accountEnabled eq true` +
    `&$select=id,displayName,userPrincipalName,mail,accountEnabled,jobTitle` +
    `&$top=999`;
  return pagedGet<GraphUser>(client, url, { ConsistencyLevel: "eventual" });
}

/**
 * Calendar events flagged as Teams/online meetings for a given user, in a
 * window. Uses /calendarView so recurring meetings expand into their
 * individual occurrences (the leaderboard counts those as separate meetings).
 */
export async function listMeetingsForUser(
  client: MicrosoftClient,
  userId: string,
  windowStart: Date,
  windowEnd: Date,
): Promise<GraphMeeting[]> {
  const params = new URLSearchParams({
    startDateTime: windowStart.toISOString(),
    endDateTime: windowEnd.toISOString(),
    $top: "500",
    // Adding isCancelled + isAllDay + showAs so downstream sync can drop
    // events that shouldn't count as meetings (see filters in sync.ts).
    $select:
      "iCalUId,id,subject,start,end,isCancelled,isAllDay,showAs,isOnlineMeeting,onlineMeetingProvider,onlineMeeting,attendees,organizer",
  });
  const url = `${GRAPH}/users/${encodeURIComponent(userId)}/calendarView?${params.toString()}`;
  try {
    const events = await pagedGet<GraphMeeting>(client, url);
    return events.filter((e) => e.isOnlineMeeting);
  } catch (err) {
    // A single user's calendar being unreadable shouldn't kill the whole sync.
    logger.warn({ err, userId }, "graph_meeting_fetch_failed");
    return [];
  }
}

/**
 * Per-user email counts for the requested period (rolling aggregate). Returns
 * one row per user with their totals over the last N days. Used only as a
 * fallback when per-day fetches aren't possible.
 */
export async function getEmailActivityCounts(
  client: MicrosoftClient,
  period: "D7" | "D30" | "D90" = "D7",
): Promise<DailyEmailCount[]> {
  const url = `${GRAPH}/reports/getEmailActivityUserDetail(period='${period}')`;
  const res = await client.fetch("graph", url, {
    headers: { Accept: "text/csv" },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Graph email report → ${res.status}: ${text.slice(0, 400)}`);
  }
  const csv = await res.text();
  return parseEmailActivityCsv(csv);
}

/**
 * Per-user email counts for a single day. Microsoft caps this to the last
 * 30 days, and today's data isn't published until tomorrow (~24h lag).
 * Each row's sent/received counts reflect that specific date — not a rolling
 * aggregate — so we can store true per-day granularity.
 */
export async function getEmailActivityForDate(
  client: MicrosoftClient,
  date: string,
): Promise<DailyEmailCount[]> {
  // Format MUST be YYYY-MM-DD with no quotes for the date= variant.
  const url = `${GRAPH}/reports/getEmailActivityUserDetail(date=${date})`;
  const res = await client.fetch("graph", url, {
    headers: { Accept: "text/csv" },
  });
  if (!res.ok) {
    const text = await res.text();
    // 404 from this endpoint = date is outside the 30-day window or hasn't
    // been published yet (today). Surface as empty rather than blowing up
    // the whole sync.
    if (res.status === 404) return [];
    throw new Error(
      `Graph email report (date=${date}) → ${res.status}: ${text.slice(0, 400)}`,
    );
  }
  const csv = await res.text();
  return parseEmailActivityCsv(csv).map((r) => ({ ...r, date }));
}

function parseEmailActivityCsv(csv: string): DailyEmailCount[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = splitCsvLine(lines[0]!);
  const upnIdx = header.findIndex((h) => h === "User Principal Name");
  const sentIdx = header.findIndex((h) => h === "Send Count");
  const receivedIdx = header.findIndex((h) => h === "Receive Count");
  const dateIdx = header.findIndex((h) => h === "Report Refresh Date");
  if (upnIdx < 0 || sentIdx < 0 || receivedIdx < 0 || dateIdx < 0) {
    logger.warn({ header }, "graph_email_report_header_unexpected");
    return [];
  }
  const out: DailyEmailCount[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]!);
    const upn = cells[upnIdx];
    if (!upn) continue;
    out.push({
      upn,
      date: cells[dateIdx] ?? "",
      sent: parseInt(cells[sentIdx] ?? "0", 10) || 0,
      received: parseInt(cells[receivedIdx] ?? "0", 10) || 0,
    });
  }
  return out;
}

// ─── online meetings + transcripts ───────────────────────────────────────────

export interface GraphOnlineMeetingRef {
  id: string;
  joinWebUrl: string;
  subject: string | null;
  startDateTime: string;
  endDateTime: string;
}

export interface GraphTranscriptRef {
  id: string;
  createdDateTime: string;
  transcriptContentUrl?: string | null;
}

export interface GraphRecordingRef {
  id: string;
  createdDateTime: string;
  recordingContentUrl?: string | null;
}

export type FindOnlineMeetingResult =
  | { kind: "ok"; meeting: GraphOnlineMeetingRef }
  | { kind: "not_found" }
  | { kind: "policy_pending" };

/**
 * Resolve a calendar event's joinWebUrl to a Graph onlineMeeting record
 * (which owns the transcript + recording collections).
 *
 * Discriminates between three failure modes so the API can give an accurate
 * hint to the UI:
 *   - `not_found`      — Graph returned 200 with an empty result, or 404.
 *                        The meeting genuinely has no onlineMeeting record
 *                        (e.g. calendar event was made outside Teams, or the
 *                        onlineMeeting has been purged by Teams retention).
 *   - `policy_pending` — Graph returned 403 with "3003: User does not have
 *                        access to lookup meeting". The app has the right
 *                        scopes, but the Teams Application Access Policy
 *                        hasn't been granted to *this specific organizer* yet
 *                        (or the grant is still propagating).
 *
 * `userObjectId` is the meeting *organizer* — Graph scopes onlineMeetings to
 * their owner.
 */
export async function findOnlineMeeting(
  client: MicrosoftClient,
  userObjectId: string,
  joinWebUrl: string,
): Promise<FindOnlineMeetingResult> {
  const url =
    `${GRAPH}/users/${encodeURIComponent(userObjectId)}/onlineMeetings` +
    `?$filter=JoinWebUrl eq '${joinWebUrl.replace(/'/g, "''")}'` +
    `&$select=id,joinWebUrl,subject,startDateTime,endDateTime`;
  const res = await client.fetch("graph", url);
  if (res.ok) {
    const body = (await res.json()) as { value?: GraphOnlineMeetingRef[] };
    return body.value?.[0]
      ? { kind: "ok", meeting: body.value[0] }
      : { kind: "not_found" };
  }
  if (res.status === 403) {
    const text = await res.text();
    // Teams-specific: "3003" == user isn't covered by an Application Access
    // Policy that includes this app. Distinct from a scope/consent failure
    // (which we'd see on ANY user).
    if (/3003|does not have access to lookup/i.test(text)) {
      return { kind: "policy_pending" };
    }
    throw new Error(`onlineMeetings lookup → 403: ${text.slice(0, 400)}`);
  }
  if (res.status === 404) return { kind: "not_found" };
  const text = await res.text();
  throw new Error(`onlineMeetings lookup → ${res.status}: ${text.slice(0, 400)}`);
}

export async function listMeetingTranscripts(
  client: MicrosoftClient,
  userObjectId: string,
  onlineMeetingId: string,
): Promise<GraphTranscriptRef[]> {
  const url =
    `${GRAPH}/users/${encodeURIComponent(userObjectId)}` +
    `/onlineMeetings/${encodeURIComponent(onlineMeetingId)}/transcripts`;
  const res = await client.fetch("graph", url);
  if (!res.ok) {
    if (res.status === 403 || res.status === 404) return [];
    const text = await res.text();
    throw new Error(`transcripts list → ${res.status}: ${text.slice(0, 400)}`);
  }
  const body = (await res.json()) as { value?: GraphTranscriptRef[] };
  return body.value ?? [];
}

export async function listMeetingRecordings(
  client: MicrosoftClient,
  userObjectId: string,
  onlineMeetingId: string,
): Promise<GraphRecordingRef[]> {
  const url =
    `${GRAPH}/users/${encodeURIComponent(userObjectId)}` +
    `/onlineMeetings/${encodeURIComponent(onlineMeetingId)}/recordings`;
  const res = await client.fetch("graph", url);
  if (!res.ok) {
    if (res.status === 403 || res.status === 404) return [];
    const text = await res.text();
    throw new Error(`recordings list → ${res.status}: ${text.slice(0, 400)}`);
  }
  const body = (await res.json()) as { value?: GraphRecordingRef[] };
  return body.value ?? [];
}

export interface GraphAttendanceReport {
  id: string;
  totalParticipantCount?: number;
  meetingStartDateTime: string;
  meetingEndDateTime: string;
}

export interface GraphAttendanceRecord {
  id: string;
  emailAddress: string | null;
  totalAttendanceInSeconds: number;
  role: "Organizer" | "Presenter" | "Attendee" | string;
  identity: {
    id: string | null;
    displayName: string | null;
    tenantId?: string | null;
  };
  attendanceIntervals: Array<{
    joinDateTime: string;
    leaveDateTime: string;
    durationInSeconds: number;
  }>;
}

/**
 * List attendance reports for an onlineMeeting. For a recurring meeting,
 * Graph returns one report per occurrence — the caller matches by
 * meetingStartDateTime. Requires OnlineMeetingArtifact.Read.All + the Teams
 * Application Access Policy on the meeting's organizer.
 *
 * `userObjectId` MUST be the true organizer of the meeting — Graph rejects
 * attendance API calls scoped to any other user.
 */
export async function listAttendanceReports(
  client: MicrosoftClient,
  userObjectId: string,
  onlineMeetingId: string,
): Promise<GraphAttendanceReport[] | { error: "policy_pending" | "not_found" }> {
  const url =
    `${GRAPH}/users/${encodeURIComponent(userObjectId)}` +
    `/onlineMeetings/${encodeURIComponent(onlineMeetingId)}/attendanceReports`;
  const res = await client.fetch("graph", url);
  if (res.ok) {
    const body = (await res.json()) as { value?: GraphAttendanceReport[] };
    return body.value ?? [];
  }
  if (res.status === 403) {
    const text = await res.text();
    if (/3003|does not have access/i.test(text)) return { error: "policy_pending" };
    throw new Error(`attendance reports → 403: ${text.slice(0, 400)}`);
  }
  if (res.status === 404) return { error: "not_found" };
  const text = await res.text();
  throw new Error(`attendance reports → ${res.status}: ${text.slice(0, 400)}`);
}

export async function listAttendanceRecords(
  client: MicrosoftClient,
  userObjectId: string,
  onlineMeetingId: string,
  reportId: string,
): Promise<GraphAttendanceRecord[]> {
  const url =
    `${GRAPH}/users/${encodeURIComponent(userObjectId)}` +
    `/onlineMeetings/${encodeURIComponent(onlineMeetingId)}` +
    `/attendanceReports/${encodeURIComponent(reportId)}/attendanceRecords`;
  const res = await client.fetch("graph", url);
  if (!res.ok) {
    if (res.status === 403 || res.status === 404) return [];
    const text = await res.text();
    throw new Error(`attendance records → ${res.status}: ${text.slice(0, 400)}`);
  }
  const body = (await res.json()) as { value?: GraphAttendanceRecord[] };
  return body.value ?? [];
}

/**
 * Fetch a single transcript's VTT content. Returns the raw body as a string.
 * Format defaults to text/vtt; pass "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
 * for DOCX if you want a downloadable file instead.
 */
export async function fetchTranscriptContent(
  client: MicrosoftClient,
  userObjectId: string,
  onlineMeetingId: string,
  transcriptId: string,
  format: "text/vtt" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document" = "text/vtt",
): Promise<{ contentType: string; body: Buffer } | null> {
  const url =
    `${GRAPH}/users/${encodeURIComponent(userObjectId)}` +
    `/onlineMeetings/${encodeURIComponent(onlineMeetingId)}` +
    `/transcripts/${encodeURIComponent(transcriptId)}/content?$format=${encodeURIComponent(format)}`;
  const res = await client.fetch("graph", url, {
    headers: { Accept: format },
  });
  if (!res.ok) {
    if (res.status === 403 || res.status === 404) return null;
    const text = await res.text();
    throw new Error(`transcript content → ${res.status}: ${text.slice(0, 400)}`);
  }
  const contentType = res.headers.get("content-type") ?? format;
  const body = Buffer.from(await res.arrayBuffer());
  return { contentType, body };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else inQ = !inQ;
    } else if (c === "," && !inQ) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}
