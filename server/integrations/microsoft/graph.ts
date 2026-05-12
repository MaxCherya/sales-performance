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
  isOnlineMeeting: boolean;
  onlineMeetingProvider: string | null;
  attendees: { emailAddress: { name?: string; address?: string }; type: string }[];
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
    $select:
      "iCalUId,id,subject,start,end,isOnlineMeeting,onlineMeetingProvider,attendees,organizer",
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
