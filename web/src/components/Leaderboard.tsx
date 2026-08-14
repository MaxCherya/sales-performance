import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useUiStore, type SortKey } from "@/stores/ui-store";
import { formatDuration, formatPercent, formatRelativeTime } from "@/lib/format";
import { downloadCsv, isoForFilename } from "@/lib/csv";
import { motion } from "motion/react";
import { ArrowDown, ArrowUp, Check, Download, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RepStats } from "@/lib/types";

const COLS: { key: SortKey; label: string; align: "left" | "right" }[] = [
  { key: "calls", label: "Calls", align: "right" },
  { key: "talkTime", label: "Talk time", align: "right" },
  { key: "connectRate", label: "Connect rate", align: "right" },
  { key: "missed", label: "Missed", align: "right" },
];

function totalCalls(r: RepStats): number {
  return r.outboundTotal + r.inboundTotal;
}

function sorter(key: SortKey): (a: RepStats, b: RepStats) => number {
  switch (key) {
    case "calls":
      return (a, b) => totalCalls(b) - totalCalls(a) || b.totalTalkSec - a.totalTalkSec;
    case "talkTime":
      return (a, b) => b.totalTalkSec - a.totalTalkSec || totalCalls(b) - totalCalls(a);
    case "connectRate":
      return (a, b) => b.connectRate - a.connectRate || totalCalls(b) - totalCalls(a);
    case "missed":
      return (a, b) => b.missed - a.missed || totalCalls(b) - totalCalls(a);
  }
}

const palette = [
  "bg-emerald-500/20 text-emerald-300 ring-emerald-400/30",
  "bg-violet-500/20 text-violet-300 ring-violet-400/30",
  "bg-amber-500/20 text-amber-300 ring-amber-400/30",
  "bg-sky-500/20 text-sky-300 ring-sky-400/30",
  "bg-rose-500/20 text-rose-300 ring-rose-400/30",
  "bg-teal-500/20 text-teal-300 ring-teal-400/30",
];

function avatarPalette(extId: string): string {
  let h = 0;
  for (let i = 0; i < extId.length; i++) h = (h * 31 + extId.charCodeAt(i)) >>> 0;
  return palette[h % palette.length]!;
}

function exportLeaderboardCsv(reps: RepStats[]): void {
  const rows = reps.map((r) => ({
    Rep: r.name,
    "Outbound calls": r.outboundTotal,
    "Inbound calls": r.inboundTotal,
    "Missed calls": r.missed,
    "Total calls": r.outboundTotal + r.inboundTotal,
    "Talk time (sec)": r.totalTalkSec,
    "Avg call (sec)": r.avgDurationSec,
    "Connect rate": (r.connectRate * 100).toFixed(1) + "%",
    "Last call": r.lastCallAt ?? "",
    "MS meetings": r.meetings?.count ?? "",
    "MS meeting minutes": r.meetings?.totalMinutes ?? "",
    "Mailbox sent": r.email?.sent ?? "",
    "Mailbox received": r.email?.received ?? "",
    "CRM calls logged": r.dynamics?.activities.phonecall ?? "",
    "CRM emails logged": r.dynamics?.activities.email ?? "",
    "CRM appointments": r.dynamics?.activities.appointment ?? "",
    "CRM tasks": r.dynamics?.activities.task ?? "",
    "Opps open": r.dynamics?.opportunities.open ?? "",
    "Opps won": r.dynamics?.opportunities.won ?? "",
    "Opps lost": r.dynamics?.opportunities.lost ?? "",
    "Open pipeline value": r.dynamics?.opportunities.openValue ?? "",
  }));
  downloadCsv(`leaderboard-${isoForFilename()}.csv`, rows);
}

export function Leaderboard({ reps }: { reps: RepStats[] }) {
  const sortBy = useUiStore((s) => s.sortBy);
  const setSortBy = useUiStore((s) => s.setSortBy);
  const selectedRepIds = useUiStore((s) => s.selectedRepIds);
  const toggleRep = useUiStore((s) => s.toggleRep);

  const sorted = useMemo(() => [...reps].sort(sorter(sortBy)), [reps, sortBy]);
  const topCalls = sorted[0] ? totalCalls(sorted[0]) : 0;
  const selectedCount = selectedRepIds.size;
  const filterActive = selectedCount > 0;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-300" />
          <CardTitle>Leaderboard</CardTitle>
          <span className="text-xs text-muted-foreground">click rows to filter</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">
            {filterActive ? `${selectedCount} selected · ` : ""}
            {reps.length} reps
          </span>
          <button
            type="button"
            onClick={() => exportLeaderboardCsv(sorted)}
            title="Download CSV"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border/70 bg-navy-800/60 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-navy-800/70 hover:text-foreground"
          >
            <Download className="h-3 w-3" />
            CSV
          </button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {reps.length === 0 ? (
          <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
            No call activity in this window yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border/70 text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 text-left font-medium">Rep</th>
                  {COLS.map((c) => (
                    <th
                      key={c.key}
                      className={cn(
                        "px-3 py-3 font-medium",
                        c.align === "right" ? "text-right" : "text-left",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSortBy(c.key)}
                        className={cn(
                          "inline-flex items-center gap-1 transition-colors hover:text-foreground",
                          sortBy === c.key && "text-foreground",
                        )}
                      >
                        {c.label}
                        {sortBy === c.key ? (
                          <ArrowDown className="h-3 w-3" />
                        ) : (
                          <ArrowUp className="h-3 w-3 opacity-30" />
                        )}
                      </button>
                    </th>
                  ))}
                  <th className="px-5 py-3 text-right font-medium">Last call</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((rep, idx) => {
                  const calls = totalCalls(rep);
                  const ratio = topCalls === 0 ? 0 : calls / topCalls;
                  const isSelected = selectedRepIds.has(rep.extId);
                  const dimmed = filterActive && !isSelected;
                  return (
                    <motion.tr
                      key={rep.extId}
                      layout
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, delay: idx * 0.02 }}
                      onClick={() => toggleRep(rep.extId)}
                      className={cn(
                        "cursor-pointer border-b border-border/70 transition-colors last:border-0",
                        isSelected
                          ? "bg-emerald-500/[0.07] hover:bg-emerald-500/[0.10]"
                          : "hover:bg-navy-800/60",
                        dimmed && "opacity-50",
                      )}
                    >
                      <td className="relative px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              "relative flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold ring-1",
                              avatarPalette(rep.extId),
                            )}
                          >
                            {rep.initials}
                            {isSelected && (
                              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[10px] text-emerald-950 ring-2 ring-card">
                                <Check className="h-3 w-3" strokeWidth={3} />
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="font-medium text-foreground">{rep.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {rep.outboundTotal} out · {rep.inboundTotal} in
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex flex-col items-end gap-1">
                          <span className="font-semibold tabular-nums text-foreground">{calls}</span>
                          <div className="h-1 w-20 overflow-hidden rounded-full bg-navy-800/70">
                            <div
                              className="h-full rounded-full bg-emerald-400/70"
                              style={{ width: `${Math.max(2, ratio * 100)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {formatDuration(rep.totalTalkSec)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Badge
                          variant={
                            rep.connectRate >= 0.6
                              ? "success"
                              : rep.connectRate >= 0.3
                                ? "warn"
                                : "outline"
                          }
                        >
                          {formatPercent(rep.connectRate, 0)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {rep.missed > 0 ? (
                          <span className="text-rose-400">{rep.missed}</span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-muted-foreground">
                        {formatRelativeTime(rep.lastCallAt)}
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
