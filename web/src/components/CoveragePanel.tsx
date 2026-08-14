import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Building2, Target, TriangleAlert, UserPlus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricInfo } from "./MetricInfo";
import { fetchCoverage } from "@/lib/api";
import { formatPercent } from "@/lib/format";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/utils";
import type { TimeRange } from "@/lib/types";

export function CoveragePanel({ range }: { range: TimeRange }) {
  const customStart = useUiStore((s) => s.customStart);
  const customEnd = useUiStore((s) => s.customEnd);

  const { data, isLoading, error } = useQuery({
    queryKey:
      range === "custom"
        ? ["coverage", "custom", customStart, customEnd]
        : ["coverage", range],
    queryFn: () => fetchCoverage(range, customStart, customEnd),
    refetchInterval: range === "custom" ? false : 5 * 60_000,
    staleTime: 60_000,
    enabled: range !== "custom" || (!!customStart && !!customEnd),
  });

  if (isLoading || !data) return null;
  if (error) return null;
  // If the org has no owner-populated accounts yet, surface a small hint.
  if (data.reps.length === 0) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <Target className="h-4 w-4 text-emerald-300" />
          <CardTitle>Lead coverage</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {data.note ??
              "Coverage will populate once Dynamics syncs lead ownership — typically within an hour of the integration's next slow tick."}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <Target className="h-4 w-4 text-emerald-300" />
        <CardTitle>Lead coverage</CardTitle>
        <MetricInfo metricKey="coverageReport" />
        <span className="ml-auto text-xs text-muted-foreground">
          Team: {data.team.touched.toLocaleString()} of{" "}
          {data.team.bookSize.toLocaleString()} leads touched ·{" "}
          <span
            className={cn(
              "font-semibold",
              data.team.coverage >= 0.5
                ? "text-emerald-300"
                : data.team.coverage >= 0.25
                  ? "text-amber-300"
                  : "text-rose-300",
            )}
          >
            {formatPercent(data.team.coverage, 0)}
          </span>
        </span>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.reps.map((rep, idx) => (
            <motion.div
              key={rep.dynamicsSystemUserId}
              layout
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.02 }}
              className="flex flex-col gap-3 rounded-lg border border-border/70 bg-navy-900/50 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-foreground">
                    {rep.name}
                  </div>
                  {rep.email && (
                    <div className="truncate text-[11px] text-muted-foreground">
                      {rep.email}
                    </div>
                  )}
                </div>
                <CoverageDial coverage={rep.coverage} />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <Cell label="Book" value={rep.bookSize.toLocaleString()} />
                <Cell label="Touched" value={rep.touchedInWindow.toLocaleString()} />
                <Cell
                  label="Untouched"
                  value={(rep.bookSize - rep.touchedInWindow).toLocaleString()}
                  tone={
                    rep.bookSize - rep.touchedInWindow > rep.bookSize / 2
                      ? "warn"
                      : undefined
                  }
                />
              </div>

              {rep.untouchedAccounts.length > 0 && (
                <details className="text-xs">
                  <summary className="flex cursor-pointer items-center gap-1.5 text-muted-foreground hover:text-foreground">
                    <TriangleAlert className="h-3 w-3 text-amber-300" />
                    {rep.untouchedAccounts.length} untouched lead
                    {rep.untouchedAccounts.length === 1 ? "" : "s"} (top 10)
                  </summary>
                  <ul className="mt-2 space-y-1 border-t border-border/70 pt-2">
                    {rep.untouchedAccounts.map((a) => (
                      <li
                        key={a.id}
                        className="flex items-center gap-1.5 truncate text-muted-foreground"
                      >
                        <UserPlus className="h-3 w-3 flex-shrink-0 text-muted-foreground/70" />
                        {a.name ?? "Untitled lead"}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </motion.div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function CoverageDial({ coverage }: { coverage: number }) {
  const pct = Math.round(coverage * 100);
  const tone =
    coverage >= 0.5 ? "emerald" : coverage >= 0.25 ? "amber" : "rose";
  const ring = {
    emerald: "ring-emerald-400/40 bg-emerald-500/15 text-emerald-200",
    amber: "ring-amber-400/40 bg-amber-500/15 text-amber-200",
    rose: "ring-rose-400/40 bg-rose-500/15 text-rose-200",
  }[tone];
  return (
    <div
      className={cn(
        "flex h-12 w-12 flex-shrink-0 flex-col items-center justify-center rounded-full ring-2",
        ring,
      )}
    >
      <span className="text-sm font-semibold tabular-nums leading-none">{pct}%</span>
    </div>
  );
}

function Cell({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "warn";
}) {
  return (
    <div className="rounded-md bg-navy-800/60 px-2 py-1.5">
      <div className="text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 font-semibold tabular-nums text-foreground",
          tone === "warn" && "text-amber-200",
        )}
      >
        {value}
      </div>
    </div>
  );
}
