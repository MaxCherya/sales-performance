import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { GroupKpiResponse, KpiRep } from "@/lib/api";
import { RepDetailModal } from "./RepDetailModal";
import { cn } from "@/lib/utils";

type SortKey =
  | "calls"
  | "meetings"
  | "callTalkSec"
  | "meetingMin"
  | "connectRate"
  | "attendanceRate";

// Team performance table — reads like a bank statement. Header row in
// deep navy with an all-caps eyebrow, hairline dividers between rows, gold
// underline on the sorted column.
export function KpiLeaderboard({ data }: { data: GroupKpiResponse }) {
  const [sortKey, setSortKey] = useState<SortKey>("calls");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [openRep, setOpenRep] = useState<KpiRep | null>(null);

  const rows = [...data.leaderboard].sort((a, b) => {
    const av = a[sortKey];
    const bv = b[sortKey];
    return sortDir === "desc" ? bv - av : av - bv;
  });
  const bench = data.meetingMinBenchmarkPerRep;
  const topCalls = Math.max(1, ...data.leaderboard.map((r) => r.calls));

  const toggleSort = (k: SortKey) => {
    if (k === sortKey) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortKey(k);
      setSortDir("desc");
    }
  };

  return (
    <>
      <section>
        <header className="mb-4 flex items-end justify-between gap-3">
          <div>
            <div className="eyebrow">Team performance</div>
            <h2 className="mt-1.5 font-display text-[1.35rem] font-normal tracking-tight text-foreground">
              Leaderboard
            </h2>
          </div>
          <p className="text-[0.72rem] uppercase tracking-[0.14em] text-muted-foreground">
            Click a row for the rep's detailed view
          </p>
        </header>

        <div className="surface-card overflow-hidden rounded-lg border border-border/70">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/70 bg-navy-900/60 text-[0.62rem] uppercase tracking-[0.18em] text-muted-foreground">
                <th className="py-3.5 pl-6 pr-2 text-left font-semibold">#</th>
                <th className="py-3.5 pr-4 text-left font-semibold">Representative</th>
                <Th label="Calls" k="calls" cur={sortKey} dir={sortDir} onClick={toggleSort} />
                <Th label="Meetings" k="meetings" cur={sortKey} dir={sortDir} onClick={toggleSort} />
                <Th label="Talk" k="callTalkSec" cur={sortKey} dir={sortDir} onClick={toggleSort} />
                <Th label={`Mtg / ${bench}m`} k="meetingMin" cur={sortKey} dir={sortDir} onClick={toggleSort} />
                <Th label="Connect" k="connectRate" cur={sortKey} dir={sortDir} onClick={toggleSort} />
                <Th label="Attend" k="attendanceRate" cur={sortKey} dir={sortDir} onClick={toggleSort} />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-muted-foreground">
                    No members in this group yet — add reps in{" "}
                    <span className="text-foreground">Groups</span>.
                  </td>
                </tr>
              )}
              {rows.map((r, i) => (
                <Row
                  key={r.extId}
                  r={r}
                  rank={i + 1}
                  bench={bench}
                  topCalls={topCalls}
                  onOpen={() => setOpenRep(r)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <RepDetailModal rep={openRep} group={data} onClose={() => setOpenRep(null)} />
    </>
  );
}

function Th({
  label,
  k,
  cur,
  dir,
  onClick,
}: {
  label: string;
  k: SortKey;
  cur: SortKey;
  dir: "asc" | "desc";
  onClick: (k: SortKey) => void;
}) {
  const active = cur === k;
  return (
    <th className="py-3.5 pr-4 text-right font-semibold">
      <button
        type="button"
        onClick={() => onClick(k)}
        className={cn(
          "inline-flex items-center gap-1 transition-colors",
          active
            ? "text-gold-300"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        {label}
        {active &&
          (dir === "desc" ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronUp className="h-3 w-3" />
          ))}
      </button>
    </th>
  );
}

function Row({
  r,
  rank,
  bench,
  topCalls,
  onOpen,
}: {
  r: KpiRep;
  rank: number;
  bench: number;
  topCalls: number;
  onOpen: () => void;
}) {
  const meetingPct = Math.min(1, r.meetingMin / bench);
  const callPct = r.calls / topCalls;
  const zero = r.calls === 0 && r.meetings === 0 && r.meetingsScheduled === 0;

  return (
    <tr
      onClick={onOpen}
      className={cn(
        "cursor-pointer border-b border-border/40 transition-colors last:border-b-0",
        "hover:bg-navy-800/40",
        zero && "opacity-45",
      )}
    >
      <td className="py-4 pl-6 pr-2 text-sm tabular-nums text-muted-foreground">
        {rank}
      </td>
      <td className="py-4 pr-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-gold-500/25 bg-navy-900/70 text-[0.68rem] font-semibold text-gold-200">
            {r.initials}
          </div>
          <span className="truncate text-sm font-medium text-foreground">
            {r.name}
          </span>
        </div>
      </td>
      <td className="py-4 pr-4 text-right">
        <div className="inline-flex flex-col items-end gap-1.5">
          <span className="ledger-num text-[0.95rem] text-foreground">
            {r.calls}
          </span>
          <span className="h-[2px] w-14 overflow-hidden rounded-full bg-navy-900/60">
            <span
              className="block h-full bg-sky-400/70"
              style={{ width: `${Math.round(callPct * 100)}%` }}
            />
          </span>
        </div>
      </td>
      <td className="py-4 pr-4 text-right">
        <div className="ledger-num text-[0.95rem] text-foreground/95">
          {r.meetings}
          {r.meetingsScheduled > r.meetings && (
            <span className="ml-1 font-sans text-[0.68rem] text-muted-foreground">
              / {r.meetingsScheduled}
            </span>
          )}
        </div>
      </td>
      <td className="py-4 pr-4 text-right ledger-num text-[0.95rem] text-foreground/95">
        {formatMin(r.callTalkSec / 60)}
      </td>
      <td className="py-4 pr-4 text-right">
        <div className="inline-flex flex-col items-end gap-1.5">
          <span className="ledger-num text-[0.95rem] text-foreground/95">
            {formatMin(r.meetingMin)}
          </span>
          <span className="h-[2px] w-14 overflow-hidden rounded-full bg-navy-900/60">
            <span
              className={cn(
                "block h-full",
                meetingPct >= 1 ? "bg-emerald-400/80" : "bg-gold-500/70",
              )}
              style={{ width: `${Math.round(meetingPct * 100)}%` }}
            />
          </span>
        </div>
      </td>
      <td className="py-4 pr-4 text-right ledger-num text-[0.95rem] text-foreground/95">
        {r.calls > 0 ? `${Math.round(r.connectRate * 100)}%` : "—"}
      </td>
      <td className="py-4 pr-6 text-right ledger-num text-[0.95rem] text-foreground/95">
        {r.meetingsScheduled > 0
          ? `${Math.round(r.attendanceRate * 100)}%`
          : "—"}
      </td>
    </tr>
  );
}

function formatMin(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "—";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
