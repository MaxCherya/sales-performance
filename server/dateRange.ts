import type { TimeRange } from "./types.js";

export interface RangeWindow {
  start: Date;
  end: Date;
  includeHourly: boolean;
  maxPages: number;
  isLive: boolean;
  freshMs: number;
}

function startOfTodayLocal(now: Date): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function rangeWindow(range: TimeRange, now: Date = new Date()): RangeWindow {
  const todayStart = startOfTodayLocal(now);

  switch (range) {
    case "today":
      return {
        start: todayStart,
        end: now,
        includeHourly: true,
        maxPages: 6,
        isLive: true,
        freshMs: 90_000,
      };

    case "yesterday": {
      const start = new Date(todayStart);
      start.setDate(start.getDate() - 1);
      const end = new Date(todayStart.getTime() - 1);
      return {
        start,
        end,
        includeHourly: true,
        maxPages: 6,
        isLive: false,
        freshMs: 60 * 60_000,
      };
    }

    case "week": {
      const start = new Date(todayStart);
      start.setDate(start.getDate() - 6);
      return {
        start,
        end: now,
        includeHourly: false,
        maxPages: 20,
        isLive: true,
        freshMs: 6 * 60_000,
      };
    }

    case "month": {
      const start = new Date(todayStart);
      start.setDate(start.getDate() - 29);
      return {
        start,
        end: now,
        includeHourly: false,
        maxPages: 40,
        isLive: false,
        freshMs: 5 * 60_000,
      };
    }

    case "thisMonth": {
      const start = new Date(todayStart);
      start.setDate(1);
      return {
        start,
        end: now,
        includeHourly: false,
        maxPages: 40,
        isLive: false,
        freshMs: 5 * 60_000,
      };
    }

    case "lastMonth": {
      const firstOfThisMonth = new Date(todayStart);
      firstOfThisMonth.setDate(1);
      const start = new Date(firstOfThisMonth);
      start.setMonth(start.getMonth() - 1);
      const end = new Date(firstOfThisMonth.getTime() - 1);
      return {
        start,
        end,
        includeHourly: false,
        maxPages: 40,
        isLive: false,
        freshMs: 60 * 60_000,
      };
    }

    case "quarter": {
      // Rolling 90 days. Distinct from calendar quarters; matches "last 90d"
      // in the UI, which is more useful than a partial current calendar Q.
      const start = new Date(todayStart);
      start.setDate(start.getDate() - 89);
      return {
        start,
        end: now,
        includeHourly: false,
        maxPages: 80,
        isLive: false,
        freshMs: 15 * 60_000,
      };
    }

    case "thisYear": {
      const start = new Date(now.getFullYear(), 0, 1);
      return {
        start,
        end: now,
        includeHourly: false,
        maxPages: 120,
        isLive: false,
        freshMs: 30 * 60_000,
      };
    }

    case "lastYear": {
      const start = new Date(now.getFullYear() - 1, 0, 1);
      const end = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59, 999);
      return {
        start,
        end,
        includeHourly: false,
        maxPages: 120,
        isLive: false,
        freshMs: 24 * 60 * 60_000,
      };
    }

    case "custom":
      // Custom windows are caller-supplied; this function shouldn't be invoked
      // for them. The /api/stats route branches to computeCustomRange instead.
      throw new Error("rangeWindow() called with range=custom — use computeCustomRange()");
  }
}
