import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { logger } from "../../logger.js";
import { toE164 } from "./phoneMatch.js";
import {
  listEnabledUsers,
  listMeetingsForUser,
  getEmailActivityForDate,
} from "./graph.js";
import {
  listActivities,
  listOpportunities,
  listContacts,
  listAccounts,
  listLeads,
  listSystemUsers,
} from "./dynamics.js";
import type { MicrosoftClient } from "./auth.js";

const locks = new Map<string, Promise<void>>();

function lockKey(orgId: string, sync: string): string {
  return `${orgId}::${sync}`;
}

// Concurrency cap for chunked parallel work. Matches Prisma's default
// connection_limit (num_cpus * 2 + 1, typically 11) — going higher just
// queues at the pool. 10 is a safe upper bound that leaves room for the
// rest of the app's reads.
const UPSERT_CONCURRENCY = 10;
// Postgres parameter limit is 65535 per query. createMany emits one parameter
// per column per row; with ~10 columns each, 1000 rows keeps us comfortably
// under the limit even after Prisma adds its own bind parameters.
const CREATE_MANY_CHUNK = 1000;

async function processInChunks<T>(
  items: T[],
  fn: (item: T) => Promise<void>,
  concurrency = UPSERT_CONCURRENCY,
): Promise<void> {
  for (let i = 0; i < items.length; i += concurrency) {
    await Promise.all(items.slice(i, i + concurrency).map(fn));
  }
}

// Hash a free-text identifier for log lines. Keeps enough signal to correlate
// repeated failures without persisting PII like a full UPN/email to the logs.
function hashForLog(v: string | null | undefined): string | null {
  if (!v) return null;
  let h = 0;
  for (let i = 0; i < v.length; i++) h = ((h << 5) - h + v.charCodeAt(i)) | 0;
  return `h${(h >>> 0).toString(36).padStart(7, "0").slice(0, 7)}`;
}

/** Wraps a sync function with a per-(org,sync) re-entrancy lock. */
async function withLock<T>(
  key: string,
  fn: () => Promise<T>,
): Promise<T | null> {
  if (locks.has(key)) {
    logger.debug({ key }, "ms_sync_already_running");
    return null;
  }
  let resolveOuter: () => void = () => {};
  const lockPromise = new Promise<void>((res) => {
    resolveOuter = res;
  });
  locks.set(key, lockPromise);
  try {
    return await fn();
  } finally {
    locks.delete(key);
    resolveOuter();
  }
}

// ─── microsoft users ─────────────────────────────────────────────────────────

export async function syncMicrosoftUsers(
  orgId: string,
  client: MicrosoftClient,
): Promise<{ upserted: number }> {
  const result = await withLock(lockKey(orgId, "ms-users"), async () => {
    const users = await listEnabledUsers(client);
    if (users.length === 0) return { upserted: 0 };

    const data: Prisma.MicrosoftUserCreateManyInput[] = users.map((u) => ({
      organizationId: orgId,
      msObjectId: u.id,
      upn: u.userPrincipalName,
      displayName: u.displayName,
      mail: u.mail,
      isEnabled: u.accountEnabled,
      jobTitle: u.jobTitle,
      syncedAt: new Date(),
    }));

    // upsert via createMany skipDuplicates + per-row update for changed fields.
    await prisma.$transaction(async (tx) => {
      await tx.microsoftUser.createMany({ data, skipDuplicates: true });
      for (const u of users) {
        await tx.microsoftUser.update({
          where: { organizationId_msObjectId: { organizationId: orgId, msObjectId: u.id } },
          data: {
            upn: u.userPrincipalName,
            displayName: u.displayName,
            mail: u.mail,
            isEnabled: u.accountEnabled,
            jobTitle: u.jobTitle,
            syncedAt: new Date(),
          },
        });
      }
    });

    logger.info({ orgId, count: users.length }, "ms_users_synced");
    return { upserted: users.length };
  });
  return result ?? { upserted: 0 };
}

// ─── meetings ────────────────────────────────────────────────────────────────

export async function syncMeetings(
  orgId: string,
  client: MicrosoftClient,
  options: { lookbackHours?: number; lookaheadHours?: number } = {},
): Promise<{ upserted: number; users: number }> {
  const result = await withLock(lockKey(orgId, "ms-meetings"), async () => {
    const now = Date.now();
    // 45 days covers the "lastMonth" range (up to 42 days back) with a small
    // margin; 7 days was leaving lastMonth / last-30 reports completely empty.
    const lookbackMs = (options.lookbackHours ?? 45 * 24) * 60 * 60_000;
    const lookaheadMs = (options.lookaheadHours ?? 24) * 60 * 60_000;
    const windowStart = new Date(now - lookbackMs);
    const windowEnd = new Date(now + lookaheadMs);

    const users = await prisma.microsoftUser.findMany({
      where: { organizationId: orgId, isEnabled: true },
      select: { msObjectId: true, upn: true, mail: true },
    });

    // Build email → msObjectId lookup so we can attribute meeting ATTENDANCE
    // to a rep even when the attendee is invited by their mail alias rather
    // than their UPN. Both mail and upn are lowercased for case-insensitive
    // matching against invitee addresses from Graph.
    const emailToObjectId = new Map<string, string>();
    const orgDomains = new Set<string>();
    for (const u of users) {
      if (u.upn) {
        const upnLc = u.upn.toLowerCase();
        emailToObjectId.set(upnLc, u.msObjectId);
        const domain = upnLc.split("@")[1];
        if (domain) orgDomains.add(domain);
      }
      if (u.mail) emailToObjectId.set(u.mail.toLowerCase(), u.msObjectId);
    }

    let total = 0;
    for (const u of users) {
      const events = await listMeetingsForUser(
        client,
        u.msObjectId,
        windowStart,
        windowEnd,
      );
      if (events.length === 0) continue;

      for (const e of events) {
        // Data hygiene: skip events that shouldn't count as meetings.
        // - isCancelled: organizer or attendee marked cancelled, still
        //   returned by calendarView but is not a real meeting.
        // - isAllDay: vacation/OOO/day-off placeholders.
        // - showAs=free: personal reminders / informational events.
        // - !isOnlineMeeting: (existing filter in listMeetingsForUser, but
        //   double-check here since fetch might change semantics later).
        if (e.isCancelled === true) continue;
        if (e.isAllDay === true) continue;
        if (e.showAs === "free") continue;
        const start = new Date(e.start.dateTime + "Z");
        const end = new Date(e.end.dateTime + "Z");
        const durationMin = Math.max(
          0,
          Math.round((end.getTime() - start.getTime()) / 60_000),
        );
        // Additional guard against ludicrous durations. Anything longer than
        // 8 hours is almost certainly an all-day/misclassified event that
        // slipped through the isAllDay check.
        if (durationMin <= 0 || durationMin > 8 * 60) continue;
        // Flatten attendees: name, email, required/optional, response, and
        // resolved msObjectId (populated when the invitee matches a tenant
        // user). The msObjectId is what KPI aggregation uses to attribute
        // "meeting attended" to a specific rep. Raw Graph payload dropped —
        // we only persist what powers the UI / aggregation.
        const attendees = (e.attendees ?? []).map((a) => {
          const email = a.emailAddress?.address ?? null;
          const emailLc = email?.toLowerCase() ?? null;
          return {
            name: a.emailAddress?.name ?? null,
            email,
            type: a.type ?? "required",
            response: a.status?.response ?? "none",
            msObjectId: emailLc ? emailToObjectId.get(emailLc) ?? null : null,
          };
        });
        // "External" = has at least one attendee whose email domain is NOT
        // one of the tenant's user domains. Fires KPI classification later.
        const hasExternalAttendee = attendees.some((a) => {
          if (!a.email) return false;
          const domain = a.email.toLowerCase().split("@")[1];
          return !!domain && !orgDomains.has(domain);
        });
        const joinWebUrl = e.onlineMeeting?.joinUrl ?? null;
        const iCalUId = e.iCalUId ?? null;
        // Resolve the TRUE organizer from Graph's event.organizer field to
        // their internal msObjectId (so attendance sync can call
        // /users/{trueOrganizer}/onlineMeetings/... which requires the meeting
        // owner). Null when the organizer isn't in our tenant.
        const trueOrganizerEmail = e.organizer?.emailAddress?.address?.toLowerCase() ?? null;
        const trueOrganizerMsId = trueOrganizerEmail
          ? emailToObjectId.get(trueOrganizerEmail) ?? null
          : null;
        try {
          await prisma.microsoftMeeting.upsert({
            where: {
              organizationId_organizerObjectId_graphEventId: {
                organizationId: orgId,
                organizerObjectId: u.msObjectId,
                graphEventId: e.id,
              },
            },
            create: {
              organizationId: orgId,
              organizerObjectId: u.msObjectId,
              organizerUpn: u.upn,
              graphEventId: e.id,
              subject: e.subject ?? null,
              startTime: start,
              endTime: end,
              durationMinutes: durationMin,
              attendeeCount: attendees.length,
              attendees: attendees as unknown as Prisma.InputJsonValue,
              joinWebUrl,
              iCalUId,
              hasExternalAttendee,
              trueOrganizerMsId,
              isOnlineMeeting: true,
            },
            update: {
              subject: e.subject ?? null,
              startTime: start,
              endTime: end,
              durationMinutes: durationMin,
              attendeeCount: attendees.length,
              attendees: attendees as unknown as Prisma.InputJsonValue,
              joinWebUrl,
              iCalUId,
              hasExternalAttendee,
              trueOrganizerMsId,
              syncedAt: new Date(),
              // Confirm the meeting is still on this user's calendar; the
              // stale-cleanup job uses this to prune deleted meetings.
              lastSeenAt: new Date(),
            },
          });
          total += 1;
        } catch (err) {
          logger.warn({ err, orgId, userId: u.msObjectId, eventId: e.id }, "ms_meeting_upsert_failed");
        }
      }
    }
    logger.info({ orgId, users: users.length, meetings: total }, "ms_meetings_synced");
    return { upserted: total, users: users.length };
  });
  return result ?? { upserted: 0, users: 0 };
}

// ─── email counts ────────────────────────────────────────────────────────────

export async function syncEmailCounts(
  orgId: string,
  client: MicrosoftClient,
): Promise<{ upserted: number }> {
  const result = await withLock(lockKey(orgId, "ms-email"), async () => {
    // Microsoft Graph's `getEmailActivityUserDetail(date=YYYY-MM-DD)` returns
    // true per-user-per-day counts (vs `period=` which only gives a rolling
    // aggregate). We loop the last 28 days — Microsoft caps the date param at
    // ~30 days, today isn't published yet, so 28 is the safe window. With ~40
    // users this is well under Graph's throttle ceiling.
    const days: string[] = [];
    const now = new Date();
    for (let i = 1; i <= 28; i++) {
      const d = new Date(now);
      d.setUTCDate(d.getUTCDate() - i);
      days.push(d.toISOString().slice(0, 10));
    }

    let totalRows = 0;
    let upserted = 0;
    let failures = 0;
    for (const day of days) {
      let rows;
      try {
        rows = await getEmailActivityForDate(client, day);
      } catch (err) {
        failures += 1;
        logger.warn({ err, orgId, day }, "ms_email_day_fetch_failed");
        continue;
      }
      totalRows += rows.length;
      const date = new Date(day + "T00:00:00Z");
      await processInChunks(rows, async (r) => {
        try {
          await prisma.microsoftEmailDaily.upsert({
            where: {
              organizationId_userUpn_date: {
                organizationId: orgId,
                userUpn: r.upn,
                date,
              },
            },
            create: {
              organizationId: orgId,
              userUpn: r.upn,
              date,
              sentCount: r.sent,
              receivedCount: r.received,
              source: "reports",
            },
            update: {
              sentCount: r.sent,
              receivedCount: r.received,
              source: "reports",
              syncedAt: new Date(),
            },
          });
          upserted += 1;
        } catch (err) {
          // upn is PII (typically firstname.lastname@company.com). Log a hash
          // instead so repeated failures can still be correlated.
          logger.warn(
            { err, orgId, userHash: hashForLog(r.upn), day },
            "ms_email_upsert_failed",
          );
        }
      });
    }
    logger.info(
      { orgId, days: days.length, rows: totalRows, upserted, failures },
      "ms_email_synced",
    );
    return { upserted };
  });
  return result ?? { upserted: 0 };
}

// ─── dynamics ────────────────────────────────────────────────────────────────

export async function syncDynamicsSystemUsers(
  orgId: string,
  client: MicrosoftClient,
): Promise<{ upserted: number }> {
  const result = await withLock(lockKey(orgId, "dyn-users"), async () => {
    const rows = await listSystemUsers(client);
    await processInChunks(rows, async (r) => {
      try {
        await prisma.dynamicsSystemUser.upsert({
          where: {
            organizationId_dynamicsSystemUserId: {
              organizationId: orgId,
              dynamicsSystemUserId: r.systemuserid,
            },
          },
          create: {
            organizationId: orgId,
            dynamicsSystemUserId: r.systemuserid,
            fullName: r.fullname,
            internalEmailAddress: r.internalemailaddress?.toLowerCase() ?? null,
            domainName: r.domainname,
            isDisabled: r.isdisabled,
            azureActiveDirectoryObjectId: r.azureactivedirectoryobjectid,
          },
          update: {
            fullName: r.fullname,
            internalEmailAddress: r.internalemailaddress?.toLowerCase() ?? null,
            domainName: r.domainname,
            isDisabled: r.isdisabled,
            azureActiveDirectoryObjectId: r.azureactivedirectoryobjectid,
            syncedAt: new Date(),
          },
        });
      } catch (err) {
        logger.warn({ err, orgId, systemuserid: r.systemuserid }, "dyn_user_upsert_failed");
      }
    });
    logger.info({ orgId, count: rows.length }, "dyn_system_users_synced");
    return { upserted: rows.length };
  });
  return result ?? { upserted: 0 };
}

export async function syncDynamicsActivities(
  orgId: string,
  client: MicrosoftClient,
  modifiedSince?: Date,
): Promise<{ upserted: number }> {
  const result = await withLock(lockKey(orgId, "dyn-activities"), async () => {
    const rows = await listActivities(client, modifiedSince);

    // We'll need owner email for cross-system aggregation; pull the cache map once.
    const systemUsers = await prisma.dynamicsSystemUser.findMany({
      where: { organizationId: orgId },
      select: { dynamicsSystemUserId: true, internalEmailAddress: true },
    });
    const emailById = new Map<string, string | null>(
      systemUsers.map((u) => [u.dynamicsSystemUserId, u.internalEmailAddress]),
    );

    await processInChunks(rows, async (r) => {
      try {
        const ownerEmail = r._ownerid_value ? emailById.get(r._ownerid_value) ?? null : null;
        await prisma.dynamicsActivity.upsert({
          where: {
            organizationId_dynamicsActivityId: {
              organizationId: orgId,
              dynamicsActivityId: r.activityid,
            },
          },
          create: {
            organizationId: orgId,
            dynamicsActivityId: r.activityid,
            activityTypeCode: r.activitytypecode,
            subject: r.subject,
            ownerSystemUserId: r._ownerid_value,
            ownerEmail,
            scheduledStart: r.scheduledstart ? new Date(r.scheduledstart) : null,
            scheduledEnd: r.scheduledend ? new Date(r.scheduledend) : null,
            actualDurationMinutes: r.actualdurationminutes,
            statusCode: r.statuscode,
            stateCode: r.statecode,
            regardingObjectId: r._regardingobjectid_value,
            regardingObjectType: null,
            modifiedOn: r.modifiedon ? new Date(r.modifiedon) : null,
          },
          update: {
            activityTypeCode: r.activitytypecode,
            subject: r.subject,
            ownerSystemUserId: r._ownerid_value,
            ownerEmail,
            scheduledStart: r.scheduledstart ? new Date(r.scheduledstart) : null,
            scheduledEnd: r.scheduledend ? new Date(r.scheduledend) : null,
            actualDurationMinutes: r.actualdurationminutes,
            statusCode: r.statuscode,
            stateCode: r.statecode,
            regardingObjectId: r._regardingobjectid_value,
            modifiedOn: r.modifiedon ? new Date(r.modifiedon) : null,
            syncedAt: new Date(),
          },
        });
      } catch (err) {
        logger.warn({ err, orgId, activityid: r.activityid }, "dyn_activity_upsert_failed");
      }
    });
    logger.info({ orgId, count: rows.length }, "dyn_activities_synced");
    return { upserted: rows.length };
  });
  return result ?? { upserted: 0 };
}

export async function syncDynamicsOpportunities(
  orgId: string,
  client: MicrosoftClient,
  modifiedSince?: Date,
): Promise<{ upserted: number }> {
  const result = await withLock(lockKey(orgId, "dyn-opps"), async () => {
    const rows = await listOpportunities(client, modifiedSince);
    const systemUsers = await prisma.dynamicsSystemUser.findMany({
      where: { organizationId: orgId },
      select: { dynamicsSystemUserId: true, internalEmailAddress: true },
    });
    const emailById = new Map<string, string | null>(
      systemUsers.map((u) => [u.dynamicsSystemUserId, u.internalEmailAddress]),
    );

    await processInChunks(rows, async (r) => {
      try {
        const ownerEmail = r._ownerid_value ? emailById.get(r._ownerid_value) ?? null : null;
        await prisma.dynamicsOpportunity.upsert({
          where: {
            organizationId_dynamicsOpportunityId: {
              organizationId: orgId,
              dynamicsOpportunityId: r.opportunityid,
            },
          },
          create: {
            organizationId: orgId,
            dynamicsOpportunityId: r.opportunityid,
            name: r.name,
            stateCode: r.statecode,
            statusCode: r.statuscode,
            estimatedValue: r.estimatedvalue,
            actualValue: r.actualvalue,
            ownerSystemUserId: r._ownerid_value,
            ownerEmail,
            customerId: r._customerid_value,
            createdOn: r.createdon ? new Date(r.createdon) : null,
            actualCloseDate: r.actualclosedate ? new Date(r.actualclosedate) : null,
            estimatedCloseDate: r.estimatedclosedate ? new Date(r.estimatedclosedate) : null,
            modifiedOn: r.modifiedon ? new Date(r.modifiedon) : null,
          },
          update: {
            name: r.name,
            stateCode: r.statecode,
            statusCode: r.statuscode,
            estimatedValue: r.estimatedvalue,
            actualValue: r.actualvalue,
            ownerSystemUserId: r._ownerid_value,
            ownerEmail,
            customerId: r._customerid_value,
            createdOn: r.createdon ? new Date(r.createdon) : null,
            actualCloseDate: r.actualclosedate ? new Date(r.actualclosedate) : null,
            estimatedCloseDate: r.estimatedclosedate ? new Date(r.estimatedclosedate) : null,
            modifiedOn: r.modifiedon ? new Date(r.modifiedon) : null,
            syncedAt: new Date(),
          },
        });
      } catch (err) {
        logger.warn({ err, orgId, opportunityid: r.opportunityid }, "dyn_opp_upsert_failed");
      }
    });
    logger.info({ orgId, count: rows.length }, "dyn_opportunities_synced");
    return { upserted: rows.length };
  });
  return result ?? { upserted: 0 };
}

export async function syncDynamicsContactsAccountsAndRebuildIndex(
  orgId: string,
  client: MicrosoftClient,
): Promise<{ contacts: number; accounts: number; indexEntries: number }> {
  const result = await withLock(
    lockKey(orgId, "dyn-contacts-accounts"),
    async () => {
      const [contacts, accounts] = await Promise.all([
        listContacts(client),
        listAccounts(client),
      ]);

      // Defensive guard: if BOTH endpoints came back with zero results,
      // assume a transient sync glitch (403 mid-flight, partial network
      // partition, etc.) and skip the destructive rebuild below. Without
      // this guard, a single bad sync truncates the entire phone index and
      // call-detail modals stop matching contacts until the next slow tick.
      if (accounts.length === 0 && contacts.length === 0) {
        logger.warn(
          { orgId },
          "dyn_contacts_accounts_empty_skipping_rebuild",
        );
        return { contacts: 0, accounts: 0, indexEntries: 0 };
      }

      // Upsert accounts first so contact parent lookups can resolve names.
      const accountNameById = new Map<string, string | null>();
      for (const a of accounts) accountNameById.set(a.accountid, a.name);
      await processInChunks(accounts, async (a) => {
        try {
          await prisma.dynamicsAccount.upsert({
            where: {
              organizationId_dynamicsAccountId: {
                organizationId: orgId,
                dynamicsAccountId: a.accountid,
              },
            },
            create: {
              organizationId: orgId,
              dynamicsAccountId: a.accountid,
              name: a.name,
              telephone1: a.telephone1,
              telephone2: a.telephone2,
              mainPhone: a.telephone3,
              primaryContactId: a._primarycontactid_value,
              ownerSystemUserId: a._ownerid_value,
              modifiedOn: a.modifiedon ? new Date(a.modifiedon) : null,
            },
            update: {
              name: a.name,
              telephone1: a.telephone1,
              telephone2: a.telephone2,
              mainPhone: a.telephone3,
              primaryContactId: a._primarycontactid_value,
              ownerSystemUserId: a._ownerid_value,
              modifiedOn: a.modifiedon ? new Date(a.modifiedon) : null,
              syncedAt: new Date(),
            },
          });
        } catch (err) {
          logger.warn({ err, accountid: a.accountid }, "dyn_account_upsert_failed");
        }
      });

      await processInChunks(contacts, async (c) => {
        const parentName = c._parentcustomerid_value
          ? accountNameById.get(c._parentcustomerid_value) ?? null
          : null;
        try {
          await prisma.dynamicsContact.upsert({
            where: {
              organizationId_dynamicsContactId: {
                organizationId: orgId,
                dynamicsContactId: c.contactid,
              },
            },
            create: {
              organizationId: orgId,
              dynamicsContactId: c.contactid,
              firstName: c.firstname,
              lastName: c.lastname,
              fullName: c.fullname,
              email: c.emailaddress1,
              telephone1: c.telephone1,
              telephone2: c.telephone2,
              mobilePhone: c.mobilephone,
              parentAccountId: c._parentcustomerid_value,
              parentAccountName: parentName,
              ownerSystemUserId: c._ownerid_value,
              modifiedOn: c.modifiedon ? new Date(c.modifiedon) : null,
            },
            update: {
              firstName: c.firstname,
              lastName: c.lastname,
              fullName: c.fullname,
              email: c.emailaddress1,
              telephone1: c.telephone1,
              telephone2: c.telephone2,
              mobilePhone: c.mobilephone,
              parentAccountId: c._parentcustomerid_value,
              parentAccountName: parentName,
              ownerSystemUserId: c._ownerid_value,
              modifiedOn: c.modifiedon ? new Date(c.modifiedon) : null,
              syncedAt: new Date(),
            },
          });
        } catch (err) {
          logger.warn({ err, contactid: c.contactid }, "dyn_contact_upsert_failed");
        }
      });

      // Rebuild the phone index. We wipe + bulk-create inside a transaction so
      // there's no window where lookups return half-truths.
      const indexRows: Prisma.PhoneIndexCreateManyInput[] = [];
      for (const a of accounts) {
        for (const raw of [a.telephone1, a.telephone2, a.telephone3]) {
          const e164 = toE164(raw);
          if (!e164) continue;
          indexRows.push({
            organizationId: orgId,
            e164,
            recordType: "account",
            recordId: a.accountid,
            recordName: a.name,
            parentId: null,
            parentName: null,
          });
        }
      }
      for (const c of contacts) {
        const parentName = c._parentcustomerid_value
          ? accountNameById.get(c._parentcustomerid_value) ?? null
          : null;
        for (const raw of [c.telephone1, c.telephone2, c.mobilephone]) {
          const e164 = toE164(raw);
          if (!e164) continue;
          indexRows.push({
            organizationId: orgId,
            e164,
            recordType: "contact",
            recordId: c.contactid,
            recordName: c.fullname ?? `${c.firstname ?? ""} ${c.lastname ?? ""}`.trim(),
            parentId: c._parentcustomerid_value,
            parentName,
          });
        }
      }

      // Rebuild in chunks: a single createMany with tens of thousands of rows
      // can blow past Postgres's parameter limit. We bracket the wipe + first
      // chunk inside a transaction so lookups never see an empty index; later
      // chunks append safely (worst case is briefly-partial results during a
      // ~100ms window, much better than a wipe-with-no-recovery).
      if (indexRows.length === 0) {
        // Safety: don't wipe to empty either. Skip the rebuild and let the
        // next successful sync pick it up.
        logger.warn(
          { orgId, contacts: contacts.length, accounts: accounts.length },
          "phone_index_skip_empty_rebuild",
        );
      } else {
        const chunks: Prisma.PhoneIndexCreateManyInput[][] = [];
        for (let i = 0; i < indexRows.length; i += CREATE_MANY_CHUNK) {
          chunks.push(indexRows.slice(i, i + CREATE_MANY_CHUNK));
        }
        // indexRows.length > 0 is guaranteed by the surrounding else, so
        // chunks[0] is guaranteed to exist — non-null assertion.
        await prisma.$transaction([
          prisma.phoneIndex.deleteMany({ where: { organizationId: orgId } }),
          prisma.phoneIndex.createMany({ data: chunks[0]! }),
        ]);
        for (let i = 1; i < chunks.length; i++) {
          await prisma.phoneIndex.createMany({ data: chunks[i]! });
        }
      }

      logger.info(
        { orgId, contacts: contacts.length, accounts: accounts.length, indexEntries: indexRows.length },
        "dyn_contacts_accounts_synced",
      );
      return {
        contacts: contacts.length,
        accounts: accounts.length,
        indexEntries: indexRows.length,
      };
    },
  );
  return result ?? { contacts: 0, accounts: 0, indexEntries: 0 };
}

// ─── leads ───────────────────────────────────────────────────────────────────

export async function syncDynamicsLeads(
  orgId: string,
  client: MicrosoftClient,
): Promise<{ upserted: number }> {
  const result = await withLock(lockKey(orgId, "dyn-leads"), async () => {
    const leads = await listLeads(client);
    let upserted = 0;
    await processInChunks(leads, async (l) => {
      try {
        await prisma.dynamicsLead.upsert({
          where: {
            organizationId_dynamicsLeadId: {
              organizationId: orgId,
              dynamicsLeadId: l.leadid,
            },
          },
          create: {
            organizationId: orgId,
            dynamicsLeadId: l.leadid,
            subject: l.subject,
            fullName: l.fullname,
            firstName: l.firstname,
            lastName: l.lastname,
            companyName: l.companyname,
            email: l.emailaddress1,
            telephone1: l.telephone1,
            mobilePhone: l.mobilephone,
            stateCode: l.statecode,
            statusCode: l.statuscode,
            ownerSystemUserId: l._ownerid_value,
            createdOn: l.createdon ? new Date(l.createdon) : null,
            modifiedOn: l.modifiedon ? new Date(l.modifiedon) : null,
          },
          update: {
            subject: l.subject,
            fullName: l.fullname,
            firstName: l.firstname,
            lastName: l.lastname,
            companyName: l.companyname,
            email: l.emailaddress1,
            telephone1: l.telephone1,
            mobilePhone: l.mobilephone,
            stateCode: l.statecode,
            statusCode: l.statuscode,
            ownerSystemUserId: l._ownerid_value,
            modifiedOn: l.modifiedon ? new Date(l.modifiedon) : null,
            syncedAt: new Date(),
          },
        });
        upserted += 1;
      } catch (err) {
        logger.warn({ err, leadid: l.leadid }, "dyn_lead_upsert_failed");
      }
    });
    logger.info({ orgId, count: upserted }, "dyn_leads_synced");
    return { upserted };
  });
  return result ?? { upserted: 0 };
}

// ─── timestamp tracking ──────────────────────────────────────────────────────

interface SyncMetadata {
  lastSync?: Record<string, string>;
}

export async function recordSyncTimestamp(
  orgId: string,
  syncName: string,
): Promise<void> {
  const integration = await prisma.integration.findUnique({
    where: {
      organizationId_provider: { organizationId: orgId, provider: "MICROSOFT" },
    },
    select: { metadata: true },
  });
  if (!integration) return;
  const meta = (integration.metadata as SyncMetadata) ?? {};
  const lastSync = { ...(meta.lastSync ?? {}), [syncName]: new Date().toISOString() };
  await prisma.integration.update({
    where: {
      organizationId_provider: { organizationId: orgId, provider: "MICROSOFT" },
    },
    data: {
      metadata: { ...meta, lastSync } as Prisma.InputJsonValue,
      lastSyncedAt: new Date(),
    },
  });
}

export async function getLastSyncTimestamp(
  orgId: string,
  syncName: string,
): Promise<Date | null> {
  const integration = await prisma.integration.findUnique({
    where: {
      organizationId_provider: { organizationId: orgId, provider: "MICROSOFT" },
    },
    select: { metadata: true },
  });
  if (!integration) return null;
  const ts = ((integration.metadata as SyncMetadata)?.lastSync ?? {})[syncName];
  return ts ? new Date(ts) : null;
}
