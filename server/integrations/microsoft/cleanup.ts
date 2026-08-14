import { prisma } from "../../db.js";
import { logger } from "../../logger.js";

// If a meeting was on someone's calendar last week but has since been
// deleted (or cancelled and pruned by Teams), our sync's upsert leaves the
// old row untouched forever. That row would then keep polluting KPI
// aggregates as a "meeting they attended" — which is wrong.
//
// This job runs on a slow interval, deletes rows whose `lastSeenAt` predates
// our current sync lookback. Only prunes rows for meetings in the sync
// lookback range (we assume anything outside it is legitimately historical
// and can stay).
export async function cleanupStaleMeetings(orgId: string): Promise<{ deleted: number }> {
  const now = Date.now();
  // Meeting sync lookback is 45 days (see syncMeetings). Anything with a
  // startTime within that window that hasn't been seen in the last 24 hours
  // is stale — the sync would have refreshed it if it were still there.
  const lookbackStart = new Date(now - 45 * 24 * 60 * 60_000);
  const staleThreshold = new Date(now - 24 * 60 * 60_000);

  const result = await prisma.microsoftMeeting.deleteMany({
    where: {
      organizationId: orgId,
      startTime: { gte: lookbackStart },
      lastSeenAt: { lt: staleThreshold },
    },
  });
  if (result.count > 0) {
    logger.info({ orgId, deleted: result.count }, "stale_meetings_pruned");
  }
  return { deleted: result.count };
}
