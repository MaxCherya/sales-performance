import { useMemo } from "react";
import { DashboardHeader } from "./components/DashboardHeader";
import { KpiGrid } from "./components/KpiGrid";
import { Leaderboard } from "./components/Leaderboard";
import { CallsByHourChart } from "./components/CallsByHourChart";
import { DirectionSplitChart } from "./components/DirectionSplitChart";
import { LiveCallFeed } from "./components/LiveCallFeed";
import { PerformanceDetails } from "./components/PerformanceDetails";
import { GroupsBar } from "./components/GroupsBar";
import { FocusView } from "./components/FocusView";
import { Skeleton } from "./components/ui/skeleton";
import { useStats } from "./hooks/use-stats";
import { useUiStore } from "./stores/ui-store";
import { scopeStats } from "./lib/scope";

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

export default function App() {
  const range = useUiStore((s) => s.range);
  const selectedRepIds = useUiStore((s) => s.selectedRepIds);
  const { data, isLoading, error } = useStats(range);

  const scoped = useMemo(
    () => (data ? scopeStats(data, selectedRepIds) : null),
    [data, selectedRepIds],
  );
  const filtered = selectedRepIds.size > 0;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <DashboardHeader generatedAt={data?.generatedAt} />

      {error ? (
        <ErrorBanner message={error instanceof Error ? error.message : String(error)} />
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

          <LiveCallFeed
            calls={scoped.calls}
            filtered={false}
            totalUnfiltered={data.calls.length}
          />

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
