import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Crown,
  Phone,
  PhoneMissed,
  Tv,
  TrendingUp,
  TrendingDown,
} from "lucide-react";
import { fetchTvData } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import type { AggregatedStats, RepStats } from "@/lib/types";
import { cn } from "@/lib/utils";

const SLIDE_DURATION_MS = 12_000;
const REFRESH_INTERVAL_MS = 30_000;
const STALE_THRESHOLD_MS = 5 * 60_000;

interface SlideDef {
  id: string;
  title: string;
  render: (stats: AggregatedStats) => React.ReactNode;
  /** If false, slide is skipped (no data). */
  available: (stats: AggregatedStats) => boolean;
}

export function TvDisplayPage() {
  const { token } = useParams<{ token: string }>();

  const { data, error, isLoading, isError } = useQuery({
    queryKey: ["tv", "data", token],
    queryFn: () => fetchTvData(token!, "today"),
    enabled: !!token,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: true,
    retry: false,
  });

  const { data: weekData } = useQuery({
    queryKey: ["tv", "data", token, "week"],
    queryFn: () => fetchTvData(token!, "week"),
    enabled: !!token,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: true,
    retry: false,
  });

  const slides = useMemo<SlideDef[]>(() => {
    return [
      {
        id: "leaderboard",
        title: "Today's leaderboard",
        render: (s) => <LeaderboardSlide stats={s} />,
        available: (s) => s.reps.length > 0,
      },
      {
        id: "topPerformer",
        title: "Top performer",
        render: (s) => <TopPerformerSlide stats={s} />,
        available: (s) => s.reps.length > 0,
      },
      {
        id: "hourly",
        title: "Hourly pulse",
        render: (s) => <HourlySlide stats={s} />,
        available: (s) => s.hourly.some((h) => h.outbound + h.inbound + h.missed > 0),
      },
      {
        id: "missed",
        title: "Missed calls",
        render: (s) => <MissedSlide stats={s} />,
        available: () => true,
      },
      {
        id: "weekTrend",
        title: "Week so far",
        render: () => <WeekSlide weekStats={weekData ?? null} />,
        available: () => !!weekData,
      },
    ];
  }, [weekData]);

  const activeSlides = useMemo(
    () => (data ? slides.filter((s) => s.available(data)) : []),
    [data, slides],
  );

  const [slideIndex, setSlideIndex] = useState(0);
  useEffect(() => {
    if (activeSlides.length === 0) return;
    const interval = setInterval(() => {
      setSlideIndex((i) => (i + 1) % activeSlides.length);
    }, SLIDE_DURATION_MS);
    return () => clearInterval(interval);
  }, [activeSlides.length]);

  // Reset index when slide deck changes shape (e.g., reps appear).
  useEffect(() => {
    if (slideIndex >= activeSlides.length && activeSlides.length > 0) {
      setSlideIndex(0);
    }
  }, [slideIndex, activeSlides.length]);

  if (isLoading) {
    return (
      <TvShell>
        <div className="flex h-full items-center justify-center text-3xl text-muted-foreground">
          <div className="flex items-center gap-3">
            <Tv className="h-8 w-8 animate-pulse" />
            Loading dashboard…
          </div>
        </div>
      </TvShell>
    );
  }

  if (isError || !data) {
    const msg = error instanceof Error ? error.message : "Couldn't load dashboard";
    const looksRevoked = msg.includes("404") || msg.includes("invalid_token");
    return (
      <TvShell>
        <div className="flex h-full flex-col items-center justify-center gap-3 text-rose-200">
          <AlertTriangle className="h-12 w-12" />
          <div className="text-3xl font-semibold">
            {looksRevoked ? "This TV link has been revoked" : "Couldn't load"}
          </div>
          <div className="text-base text-rose-200/70">
            {looksRevoked
              ? "Ask your admin to issue a new link."
              : "Will retry automatically. " + msg}
          </div>
        </div>
      </TvShell>
    );
  }

  if (activeSlides.length === 0) {
    return (
      <TvShell tokenName={data.tokenName} stats={data}>
        <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
          <Phone className="h-16 w-16 opacity-40" />
          <div className="mt-4 text-3xl font-semibold text-foreground/80">
            No calls yet today
          </div>
          <div className="mt-1 text-base">
            The dashboard will fill up as your team makes calls.
          </div>
        </div>
      </TvShell>
    );
  }

  const slide = activeSlides[slideIndex];

  return (
    <TvShell tokenName={data.tokenName} stats={data}>
      <div className="relative flex h-full flex-col">
        <div className="absolute left-0 right-0 top-0 flex items-center justify-between px-[3vw] pt-[2vw]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
              <Phone className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <div className="text-base font-semibold text-foreground">
                  {data.tokenName}
                </div>
                {data.scopedGroups?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {data.scopedGroups.map((g) => (
                      <span
                        key={g}
                        className="rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {slide?.title}
              </div>
            </div>
          </div>
          <LiveIndicator stats={data} />
        </div>

        <div className="flex flex-1 items-center justify-center px-[4vw] pt-[8vw] pb-[5vw]">
          <AnimatePresence mode="wait">
            <motion.div
              key={slide?.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.5 }}
              className="h-full w-full"
            >
              {slide?.render(data)}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="absolute inset-x-0 bottom-[2vw] flex justify-center gap-2">
          {activeSlides.map((s, i) => (
            <div
              key={s.id}
              className={cn(
                "h-1 rounded-full transition-all duration-500",
                i === slideIndex
                  ? "w-12 bg-emerald-400"
                  : "w-2 bg-white/20",
              )}
            />
          ))}
        </div>
      </div>
    </TvShell>
  );
}

function TvShell({
  children,
  tokenName,
  stats,
}: {
  children: React.ReactNode;
  tokenName?: string;
  stats?: AggregatedStats & { cacheAgeMs?: number };
}) {
  void tokenName;
  void stats;
  return (
    <div
      className="fixed inset-0 overflow-hidden bg-background"
      style={{
        backgroundImage:
          "radial-gradient(circle at 20% 0%, rgba(16,185,129,0.10), transparent 40%), radial-gradient(circle at 80% 100%, rgba(139,92,246,0.08), transparent 40%)",
      }}
    >
      <div className="h-full">{children}</div>
    </div>
  );
}

function LiveIndicator({ stats }: { stats: AggregatedStats & { cacheAgeMs?: number } }) {
  const stale = (stats.cacheAgeMs ?? 0) > STALE_THRESHOLD_MS;
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium",
        stale
          ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
          : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          stale ? "bg-amber-400" : "animate-pulse bg-emerald-400",
        )}
      />
      {stale ? "Stale" : "Live"} ·{" "}
      {new Date(stats.generatedAt).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })}
    </div>
  );
}

// ─── slides ──────────────────────────────────────────────────────────────────

const REP_PALETTE = [
  "from-emerald-500/40 to-emerald-500/10",
  "from-violet-500/40 to-violet-500/10",
  "from-amber-500/40 to-amber-500/10",
  "from-sky-500/40 to-sky-500/10",
  "from-rose-500/40 to-rose-500/10",
  "from-teal-500/40 to-teal-500/10",
];

function repColor(extId: string): string {
  let h = 0;
  for (let i = 0; i < extId.length; i++) h = (h * 31 + extId.charCodeAt(i)) >>> 0;
  return REP_PALETTE[h % REP_PALETTE.length]!;
}

function LeaderboardSlide({ stats }: { stats: AggregatedStats }) {
  const top = stats.reps
    .slice()
    .sort(
      (a, b) =>
        b.outboundTotal + b.inboundTotal - (a.outboundTotal + a.inboundTotal),
    )
    .slice(0, 6);
  const max = Math.max(...top.map((r) => r.outboundTotal + r.inboundTotal), 1);

  return (
    <div className="mx-auto flex h-full max-w-7xl flex-col">
      <div className="mb-[2vh] text-[clamp(1.5rem,2.5vw,2.5rem)] font-bold text-foreground">
        Today's leaderboard
      </div>
      <div className="flex flex-1 flex-col justify-around gap-[1.5vh]">
        {top.map((rep, i) => {
          const total = rep.outboundTotal + rep.inboundTotal;
          const pct = (total / max) * 100;
          return (
            <motion.div
              key={rep.extId}
              initial={{ x: -20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: i * 0.08 }}
              className="flex items-center gap-4"
            >
              <div className="w-10 text-right text-2xl font-bold text-muted-foreground">
                {i + 1}
              </div>
              <div
                className={cn(
                  "flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-xl font-bold text-foreground ring-1 ring-white/10",
                  repColor(rep.extId),
                )}
              >
                {rep.initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="truncate text-2xl font-semibold text-foreground">
                    {rep.name}
                  </div>
                  <div className="flex items-baseline gap-3 text-foreground">
                    <span className="text-3xl font-bold tabular-nums">
                      {total}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {formatDuration(rep.totalTalkSec)}
                    </span>
                  </div>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/5">
                  <motion.div
                    className={cn(
                      "h-full rounded-full bg-gradient-to-r",
                      repColor(rep.extId),
                    )}
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.6, delay: i * 0.08 + 0.15 }}
                  />
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

function TopPerformerSlide({ stats }: { stats: AggregatedStats }) {
  const top = stats.reps[0];
  if (!top) return null;
  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col items-center justify-center text-center">
      <Crown className="h-16 w-16 text-amber-300" />
      <div className="mt-4 text-lg uppercase tracking-widest text-amber-200">
        Top performer
      </div>
      <div className="mt-3 text-[clamp(3rem,7vw,6rem)] font-bold leading-none text-foreground">
        {top.name}
      </div>
      <div className="mt-10 grid grid-cols-2 gap-6 sm:grid-cols-4">
        <BigStat label="Calls" value={top.outboundTotal + top.inboundTotal} />
        <BigStat label="Talk time" value={formatDuration(top.totalTalkSec)} />
        <BigStat
          label="Connect rate"
          value={`${Math.round(top.connectRate * 100)}%`}
        />
        <BigStat label="Avg call" value={formatDuration(top.avgDurationSec)} />
      </div>
    </div>
  );
}

function BigStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/5 bg-white/[0.02] px-6 py-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 text-[clamp(2rem,3.5vw,3rem)] font-bold tabular-nums text-foreground">
        {value}
      </div>
    </div>
  );
}

function HourlySlide({ stats }: { stats: AggregatedStats }) {
  const max = Math.max(
    ...stats.hourly.map((h) => h.outbound + h.inbound + h.missed),
    1,
  );
  // Show business hours 7-19 by default, but extend if traffic outside
  let startH = 7;
  let endH = 19;
  for (let h = 0; h < 24; h++) {
    const total = stats.hourly[h]?.outbound ?? 0;
    if ((stats.hourly[h]?.outbound ?? 0) + (stats.hourly[h]?.inbound ?? 0) + (stats.hourly[h]?.missed ?? 0) > 0) {
      if (h < startH) startH = h;
      if (h > endH) endH = h;
      void total;
    }
  }
  const hours = stats.hourly.slice(startH, endH + 1);
  const peakHour = hours.reduce(
    (best, h) => (h.outbound + h.inbound + h.missed > best.total ? { hour: h.hour, total: h.outbound + h.inbound + h.missed } : best),
    { hour: 0, total: 0 },
  );

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col">
      <div className="text-[clamp(1.5rem,2.5vw,2.5rem)] font-bold text-foreground">
        Hourly pulse
      </div>
      <div className="text-base text-muted-foreground">
        Peak hour: {peakHour.hour}:00 with {peakHour.total} calls
      </div>
      <div className="mt-[3vh] flex flex-1 items-end justify-between gap-2">
        {hours.map((h, idx) => {
          const total = h.outbound + h.inbound + h.missed;
          const pct = (total / max) * 100;
          return (
            <motion.div
              key={h.hour}
              initial={{ height: 0 }}
              animate={{ height: `${pct}%` }}
              transition={{ delay: idx * 0.04, duration: 0.5 }}
              className="relative flex flex-1 flex-col items-center justify-end"
              style={{ minHeight: "20%" }}
            >
              <div className="absolute -top-7 text-sm font-semibold tabular-nums text-foreground">
                {total > 0 ? total : ""}
              </div>
              <div
                className={cn(
                  "w-full rounded-t-lg bg-gradient-to-t",
                  h.hour === peakHour.hour
                    ? "from-amber-500/60 to-amber-400/30"
                    : "from-emerald-500/50 to-emerald-400/15",
                )}
                style={{ height: "100%" }}
              />
              <div className="mt-1 text-xs tabular-nums text-muted-foreground">
                {h.hour}
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

function MissedSlide({ stats }: { stats: AggregatedStats }) {
  const missed = stats.totals.missed;
  const recentMissed = stats.calls.filter((c) => c.missed).slice(0, 5);

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col">
      <div className="flex items-center gap-3">
        <PhoneMissed
          className={cn(
            "h-12 w-12",
            missed > 0 ? "text-rose-400" : "text-emerald-400",
          )}
        />
        <div className="text-[clamp(1.5rem,2.5vw,2.5rem)] font-bold text-foreground">
          Missed calls today
        </div>
      </div>

      <div className="mt-[3vh] flex flex-1 flex-col items-center justify-center text-center">
        <div
          className={cn(
            "text-[clamp(8rem,18vw,16rem)] font-bold leading-none tabular-nums",
            missed === 0
              ? "text-emerald-400"
              : missed < 5
                ? "text-amber-300"
                : "text-rose-400",
          )}
        >
          {missed}
        </div>
        <div className="mt-2 text-xl text-muted-foreground">
          {missed === 0
            ? "Nothing missed — great work."
            : `${missed} call${missed === 1 ? "" : "s"} went unanswered`}
        </div>
      </div>

      {recentMissed.length > 0 && (
        <div className="space-y-1 rounded-2xl border border-rose-400/10 bg-rose-500/[0.04] p-4">
          <div className="mb-2 text-xs uppercase tracking-wider text-rose-200/80">
            Most recent
          </div>
          {recentMissed.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-3 text-base"
            >
              <span className="truncate font-medium text-foreground">
                {c.counterpartyName}
              </span>
              <span className="text-sm text-muted-foreground">
                {new Date(c.startTime).toLocaleTimeString(undefined, {
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function WeekSlide({ weekStats }: { weekStats: AggregatedStats | null }) {
  if (!weekStats) return null;
  const weekTop = weekStats.reps.slice(0, 5);
  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col">
      <div className="text-[clamp(1.5rem,2.5vw,2.5rem)] font-bold text-foreground">
        Week so far
      </div>
      <div className="text-base text-muted-foreground">
        Last 7 days · {weekStats.totals.calls} calls ·{" "}
        {formatDuration(weekStats.totals.totalTalkSec)} on the phone
      </div>

      <div className="mt-[2vh] grid grid-cols-2 gap-4">
        <BigStat label="Total calls" value={weekStats.totals.calls} />
        <BigStat
          label="Connect rate"
          value={`${Math.round(weekStats.totals.connectRate * 100)}%`}
        />
        <BigStat
          label="Active reps"
          value={weekStats.totals.activeReps}
        />
        <BigStat
          label="Talk time"
          value={formatDuration(weekStats.totals.totalTalkSec)}
        />
      </div>

      <div className="mt-[3vh] flex-1 overflow-hidden">
        <div className="mb-2 text-base font-semibold text-foreground">
          Top reps this week
        </div>
        <div className="space-y-2">
          {weekTop.map((rep, i) => (
            <RepCompactRow key={rep.extId} rep={rep} rank={i + 1} />
          ))}
        </div>
      </div>
    </div>
  );
}

function RepCompactRow({ rep, rank }: { rep: RepStats; rank: number }) {
  const total = rep.outboundTotal + rep.inboundTotal;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
      <div className="w-7 text-center text-lg font-bold text-muted-foreground">
        {rank}
      </div>
      <div
        className={cn(
          "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-base font-bold text-foreground",
          repColor(rep.extId),
        )}
      >
        {rep.initials}
      </div>
      <div className="min-w-0 flex-1 truncate text-lg font-semibold text-foreground">
        {rep.name}
      </div>
      <div className="flex items-center gap-2 text-sm">
        <TrendIcon connectRate={rep.connectRate} />
        <span className="font-bold tabular-nums text-foreground">{total}</span>
        <span className="text-muted-foreground">
          {formatDuration(rep.totalTalkSec)}
        </span>
      </div>
    </div>
  );
}

function TrendIcon({ connectRate }: { connectRate: number }) {
  if (connectRate >= 0.6) return <TrendingUp className="h-4 w-4 text-emerald-400" />;
  if (connectRate <= 0.3) return <TrendingDown className="h-4 w-4 text-rose-400" />;
  return null;
}
