import { useMemo } from "react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { KpiGrid } from "@/components/KpiGrid";
import { Leaderboard } from "@/components/Leaderboard";
import { CallsByHourChart } from "@/components/CallsByHourChart";
import { DirectionSplitChart } from "@/components/DirectionSplitChart";
import { LiveCallFeed } from "@/components/LiveCallFeed";
import { PerformanceDetails } from "@/components/PerformanceDetails";
import { PipelinePanel } from "@/components/PipelinePanel";
import { CoveragePanel } from "@/components/CoveragePanel";
import { RepRoster } from "@/components/RepRoster";
import { GroupsBar } from "@/components/GroupsBar";
import { FocusView } from "@/components/FocusView";
import { Skeleton } from "@/components/ui/skeleton";
import { useStats } from "@/hooks/use-stats";
import { useUiStore } from "@/stores/ui-store";
import { scopeStats } from "@/lib/scope";

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-28 rounded-xl" />
      ))}
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
      <div className="font-semibold">Couldn't reach the API</div>
      <div className="mt-1 text-rose-200/80">{message}</div>
    </div>
  );
}

function StaleChip({ ageMs }: { ageMs: number }) {
  const secs = Math.round(ageMs / 1000);
  const label =
    secs < 60
      ? `${secs}s ago`
      : secs < 3600
        ? `${Math.round(secs / 60)}m ago`
        : `${Math.round(secs / 3600)}h ago`;
  return (
    <div className="inline-flex items-center gap-2 self-start rounded-full border border-amber-400/20 bg-amber-500/[0.06] px-3 py-1 text-xs text-amber-200">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
      <span className="font-medium">Live data unavailable</span>
      <span className="text-amber-200/70">· showing last update {label}</span>
    </div>
  );
}

export function DashboardPage() {
  const range = useUiStore((s) => s.range);
  const selectedRepIds = useUiStore((s) => s.selectedRepIds);
  const { data, isLoading, error } = useStats(range);

  const scoped = useMemo(
    () => (data ? scopeStats(data, selectedRepIds) : null),
    [data, selectedRepIds],
  );
  const filtered = selectedRepIds.size > 0;
  // Show the hard "API unreachable" banner only when we have NOTHING to
  // render — otherwise keep the last successful data on screen and surface
  // a soft chip.
  const hasData = !!data && !!scoped;
  const showHardError = !!error && !hasData;
  const showStaleChip = (data?.stale === true) || (!!error && hasData);

  return (
    <div className="flex flex-col gap-6">
      <DashboardHeader generatedAt={data?.generatedAt} />

      {showHardError ? (
        <ErrorBanner message={error instanceof Error ? error.message : String(error)} />
      ) : null}
      {showStaleChip && data?.cacheAgeMs !== undefined ? (
        <StaleChip ageMs={data.cacheAgeMs} />
      ) : null}

      {isLoading || !data || !scoped ? (
        <>
          <DashboardSkeleton />
          <Skeleton className="h-64 rounded-xl" />
        </>
      ) : filtered ? (
        <>
          <GroupsBar allReps={data.reps} />
          <KpiGrid stats={scoped} />
          <FocusView
            scopedStats={scoped}
            allReps={data.reps}
            totalUnfilteredCalls={data.calls.length}
          />
          <Leaderboard reps={data.reps} />
          <DashboardFooter
            windowStart={data.windowStart}
            windowEnd={data.windowEnd}
            generatedAt={data.generatedAt}
          />
        </>
      ) : (
        <>
          <GroupsBar allReps={data.reps} />
          <KpiGrid stats={scoped} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <Leaderboard reps={data.reps} />
            </div>
            <div className="lg:col-span-2">
              <PerformanceDetails scopedStats={scoped} allReps={data.reps} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <div className="lg:col-span-3">
              {scoped.hourly.length > 0 ? (
                <CallsByHourChart stats={scoped} />
              ) : (
                <DirectionSplitChart stats={scoped} />
              )}
            </div>
            <div className="lg:col-span-2">
              {scoped.hourly.length > 0 ? (
                <DirectionSplitChart stats={scoped} />
              ) : (
                <PlaceholderWindow totalCalls={scoped.totals.calls} />
              )}
            </div>
          </div>

          <RepRoster reps={data.reps} />

          <CoveragePanel range={range} />

          <LiveCallFeed
            calls={scoped.calls}
            filtered={false}
            totalUnfiltered={data.calls.length}
          />

          {scoped.pipeline && <PipelinePanel pipeline={scoped.pipeline} />}

          <DashboardFooter
            windowStart={data.windowStart}
            windowEnd={data.windowEnd}
            generatedAt={data.generatedAt}
          />
        </>
      )}
    </div>
  );
}

function DashboardFooter({
  windowStart,
  windowEnd,
  generatedAt,
}: {
  windowStart: string;
  windowEnd: string;
  generatedAt: string;
}) {
  return (
    <footer className="mt-2 text-center text-xs text-muted-foreground">
      Window {new Date(windowStart).toLocaleString()} →{" "}
      {new Date(windowEnd).toLocaleString()} · generated{" "}
      {new Date(generatedAt).toLocaleTimeString()}
    </footer>
  );
}

function PlaceholderWindow({ totalCalls }: { totalCalls: number }) {
  return (
    <div className="flex h-full min-h-[260px] items-center justify-center rounded-xl border border-white/5 bg-card/50 text-sm text-muted-foreground">
      <div className="text-center">
        <div className="text-3xl font-semibold text-foreground">{totalCalls}</div>
        <div className="mt-1">calls in the selected window</div>
      </div>
    </div>
  );
}
