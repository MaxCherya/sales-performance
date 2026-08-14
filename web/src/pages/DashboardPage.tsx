import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Users } from "lucide-react";
import { GroupSelector } from "@/components/GroupSelector";
import { DateRangeSelector } from "@/components/DateRangeSelector";
import { BriefingCard } from "@/components/BriefingCard";
import { RepGrid } from "@/components/RepGrid";
import { LiveMeetingsPanel } from "@/components/LiveMeetingsPanel";
import { DataQualityBanner } from "@/components/DataQualityBanner";
import { KpiLeaderboard } from "@/components/KpiLeaderboard";
import { Skeleton } from "@/components/ui/skeleton";
import { useGroupKpis } from "@/hooks/use-kpis";
import { useUiStore } from "@/stores/ui-store";
import { RANGE_LABELS, type TimeRange } from "@/lib/types";

// Overview page — new IA. Flow:
//   Row 1: page header (title + controls, no more giant hero gradient block)
//   Row 2: BriefingCard — the "morning report" summary with delta chips
//   Row 3: two-column workspace — RepGrid (left, 2/3) + LiveMeetingsPanel (right, 1/3)
//   Row 4: Leaderboard as a supporting comparison table
// Data-quality banner appears above the workspace only when there's something
// to warn about.
export function DashboardPage() {
  const activeGroupId = useUiStore((s) => s.activeGroupId);
  const range = useUiStore((s) => s.range);
  const customStart = useUiStore((s) => s.customStart);
  const customEnd = useUiStore((s) => s.customEnd);
  const setRange = useUiStore((s) => s.setRange);
  const setCustomRange = useUiStore((s) => s.setCustomRange);

  const primary = useGroupKpis(activeGroupId, range, customStart, customEnd);

  // Comparison period — same window length, shifted back by one length. Lets
  // the BriefingCard show trend arrows without a dedicated backend route.
  const compareWindow = useMemo(
    () => computeComparisonWindow(range, customStart, customEnd),
    [range, customStart, customEnd],
  );
  const comparison = useGroupKpis(
    activeGroupId,
    "custom",
    compareWindow.start,
    compareWindow.end,
  );

  const rangeLabel =
    range === "custom" && customStart && customEnd
      ? `${formatShortDate(customStart)} — ${formatShortDate(customEnd)}`
      : RANGE_LABELS[range];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Overview"
        subtitle={
          activeGroupId
            ? `${rangeLabel} · ${primary.data?.group.name ?? "loading"}`
            : "Choose a group to see performance"
        }
        controls={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeSelector
              range={range}
              customStart={customStart}
              customEnd={customEnd}
              onChange={(input) => {
                if (input.range === "custom" && input.customStart && input.customEnd) {
                  setCustomRange(input.customStart, input.customEnd);
                } else {
                  setRange(input.range);
                }
              }}
            />
            <GroupSelector />
          </div>
        }
      />

      {!activeGroupId ? (
        <NoGroupState />
      ) : (
        <>
          {primary.data && <DataQualityBanner dq={primary.data.dataQuality} />}

          {primary.error ? (
            <ErrorBanner error={primary.error} />
          ) : primary.isLoading || !primary.data ? (
            <BriefingSkeleton />
          ) : (
            <BriefingCard
              primary={primary.data}
              comparison={comparison.data}
              rangeLabel={rangeLabel}
            />
          )}

          {/* Workspace: rep grid + live activity side-by-side */}
          {primary.data && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <RepGrid data={primary.data} groupId={activeGroupId} />
              <LiveMeetingsPanel groupId={activeGroupId} />
            </div>
          )}

          {primary.data && <KpiLeaderboard data={primary.data} />}
        </>
      )}
    </div>
  );
}

function PageHeader({
  title,
  subtitle,
  controls,
}: {
  title: string;
  subtitle?: string;
  controls?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
      <div>
        <div className="eyebrow">Commercial performance</div>
        <h1 className="mt-2 font-display text-[2rem] font-normal leading-tight tracking-tight text-foreground">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
        )}
      </div>
      {controls && <div className="flex items-center gap-2">{controls}</div>}
    </header>
  );
}

function NoGroupState() {
  return (
    <div className="surface-card rounded-lg border border-border/70 p-14 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-gold-500/30 bg-navy-900/70 text-gold-400">
        <Users className="h-5 w-5" />
      </div>
      <div className="eyebrow mt-6">No selection</div>
      <div className="mt-2 font-display text-[1.35rem] font-normal tracking-tight text-foreground">
        Select a group to view performance
      </div>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Every view is scoped to one team at a time. Pick a group from the header
        selector, or create your first one.
      </p>
      <div className="mt-6 flex items-center justify-center">
        <Link
          to="/groups"
          className="inline-flex items-center gap-1.5 rounded-sm border border-gold-500/25 bg-navy-800/70 px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-gold-500/55 hover:bg-navy-700/80 hover:text-gold-100"
        >
          Manage groups
        </Link>
      </div>
    </div>
  );
}

function BriefingSkeleton() {
  return (
    <div className="surface-card rounded-lg border border-border/70 p-6">
      <Skeleton className="mb-5 h-3 w-40" />
      <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    </div>
  );
}

function ErrorBanner({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div className="rounded-sm border border-rose-500/30 bg-rose-950/40 p-4 text-sm text-rose-100">
      <div className="eyebrow" style={{ color: "oklch(0.84 0.055 20)" }}>
        Connection error
      </div>
      <div className="mt-1.5 font-semibold text-rose-100">Couldn't reach the API</div>
      <div className="mt-1 text-rose-100/80">{msg}</div>
    </div>
  );
}

// Given the current range, return a same-length window immediately preceding
// it — used for the BriefingCard trend deltas. Returns ISO strings so this
// slots directly into useGroupKpis(customStart, customEnd).
function computeComparisonWindow(
  range: TimeRange,
  customStart: string | null,
  customEnd: string | null,
): { start: string; end: string } {
  const now = new Date();
  let curStart: Date;
  let curEnd: Date;
  if (range === "custom" && customStart && customEnd) {
    curStart = new Date(customStart);
    curEnd = new Date(customEnd);
  } else {
    const w = windowForRange(range, now);
    curStart = w.start;
    curEnd = w.end;
  }
  const lenMs = curEnd.getTime() - curStart.getTime();
  const prevEnd = new Date(curStart.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - lenMs);
  return { start: prevStart.toISOString(), end: prevEnd.toISOString() };
}

function windowForRange(range: TimeRange, now: Date): { start: Date; end: Date } {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (range) {
    case "today":
      return { start: startOfDay, end: now };
    case "yesterday": {
      const start = new Date(startOfDay);
      start.setDate(start.getDate() - 1);
      const end = new Date(startOfDay.getTime() - 1);
      return { start, end };
    }
    case "week": {
      const start = new Date(startOfDay);
      start.setDate(start.getDate() - 6);
      return { start, end: now };
    }
    case "month": {
      const start = new Date(startOfDay);
      start.setDate(start.getDate() - 29);
      return { start, end: now };
    }
    case "quarter": {
      const start = new Date(startOfDay);
      start.setDate(start.getDate() - 89);
      return { start, end: now };
    }
    case "thisMonth": {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { start, end: now };
    }
    case "lastMonth": {
      const firstOfThis = new Date(now.getFullYear(), now.getMonth(), 1);
      const start = new Date(firstOfThis);
      start.setMonth(start.getMonth() - 1);
      const end = new Date(firstOfThis.getTime() - 1);
      return { start, end };
    }
    case "thisYear": {
      const start = new Date(now.getFullYear(), 0, 1);
      return { start, end: now };
    }
    case "lastYear": {
      const start = new Date(now.getFullYear() - 1, 0, 1);
      const end = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59, 999);
      return { start, end };
    }
    case "custom":
    default:
      return { start: startOfDay, end: now };
  }
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
