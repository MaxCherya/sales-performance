import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Headphones,
  PhoneMissed,
  Radio,
} from "lucide-react";
import { formatClockTime, formatDuration, formatPhone, formatRelativeTime } from "@/lib/format";
import { CallDetailModal } from "./CallDetailModal";
import { downloadCsv, isoForFilename } from "@/lib/csv";
import { cn } from "@/lib/utils";
import type { CallItem } from "@/lib/types";

function exportCallsCsv(calls: CallItem[]): void {
  const rows = calls.map((c) => ({
    "Start time": c.startTime,
    Rep: c.repName,
    Direction: c.direction,
    "Counterparty name": c.contact?.name ?? c.counterpartyName,
    "Counterparty number": c.counterpartyNumber,
    "Parent account": c.contact?.parentName ?? "",
    "Duration (sec)": c.durationSec,
    Result: c.result,
    Missed: c.missed ? "yes" : "no",
    Connected: c.connected ? "yes" : "no",
    Recording: c.hasRecording ? "yes" : "no",
    "CRM match": c.contact?.type ?? "",
  }));
  downloadCsv(`calls-${isoForFilename()}.csv`, rows);
}

function rowIcon(item: CallItem) {
  if (item.direction === "Inbound" && item.durationSec === 0) {
    return <PhoneMissed className="h-4 w-4 text-rose-400" />;
  }
  if (item.direction === "Outbound") {
    return <ArrowUpRight className="h-4 w-4 text-emerald-400" />;
  }
  return <ArrowDownLeft className="h-4 w-4 text-violet-400" />;
}

function rowBadge(item: CallItem) {
  if (item.direction === "Inbound" && item.durationSec === 0) return "Missed";
  if (item.durationSec === 0) return "No answer";
  return formatDuration(item.durationSec);
}

const MAX_RENDERED = 100;

export function LiveCallFeed({
  calls,
  filtered,
  totalUnfiltered,
}: {
  calls: CallItem[];
  filtered: boolean;
  totalUnfiltered: number;
}) {
  const [, force] = useState(0);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  useEffect(() => {
    const id = setInterval(() => force((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const visible = calls.slice(0, MAX_RENDERED);
  const truncated = calls.length > MAX_RENDERED;
  const title = filtered ? "Calls" : "Live feed";
  const subtitle = filtered
    ? `${calls.length} of ${totalUnfiltered}`
    : `last ${visible.length}`;

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex flex-row items-center gap-2">
        <Radio className="h-4 w-4 text-emerald-300" />
        <CardTitle>{title}</CardTitle>
        <span className="ml-auto text-xs text-muted-foreground">{subtitle}</span>
        {calls.length > 0 && (
          <button
            type="button"
            onClick={() => exportCallsCsv(calls)}
            title="Download CSV"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border/70 bg-navy-800/60 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-navy-800/70 hover:text-foreground"
          >
            <Download className="h-3 w-3" />
            CSV
          </button>
        )}
      </CardHeader>
      <CardContent className="flex-1 overflow-hidden p-0">
        {calls.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {filtered ? "No calls for this selection." : "Quiet so far. Calls will stream in here."}
          </div>
        ) : (
          <ul className="scrollbar-thin max-h-[480px] divide-y divide-border/70 overflow-y-auto">
            <AnimatePresence initial={false}>
              {visible.map((item) => {
                const missed = item.direction === "Inbound" && item.durationSec === 0;
                return (
                  <motion.li
                    key={item.id}
                    layout
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 16 }}
                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    onClick={() => setActiveCallId(item.id)}
                    className="flex cursor-pointer items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-navy-800/60"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-800/70 ring-1 ring-border/70">
                      {rowIcon(item)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-foreground">{item.repName}</span>
                        <span className="text-xs text-muted-foreground">·</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {item.contact?.name ||
                            item.counterpartyName ||
                            formatPhone(item.counterpartyNumber)}
                        </span>
                        {item.contact && (
                          <span className="inline-flex items-center rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-200 ring-1 ring-sky-400/20">
                            CRM
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {item.contact?.parentName && (
                          <>
                            <span className="text-foreground/70">
                              {item.contact.parentName}
                            </span>
                            <span> · </span>
                          </>
                        )}
                        {formatClockTime(item.startTime)} · {formatRelativeTime(item.startTime)}
                      </div>
                    </div>
                    {item.hasRecording && (
                      <span
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-violet-500/15 text-violet-300"
                        title="Recording available — click to listen"
                      >
                        <Headphones className="h-3 w-3" />
                      </span>
                    )}
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 text-xs font-medium tabular-nums",
                        missed
                          ? "bg-rose-500/15 text-rose-300"
                          : item.durationSec > 0
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-navy-800/70 text-muted-foreground",
                      )}
                    >
                      {rowBadge(item)}
                    </span>
                  </motion.li>
                );
              })}
            </AnimatePresence>
            {truncated && (
              <li className="px-5 py-2 text-center text-xs text-muted-foreground">
                Showing first {MAX_RENDERED} of {calls.length}
              </li>
            )}
          </ul>
        )}
      </CardContent>
      <CallDetailModal
        callId={activeCallId}
        onClose={() => setActiveCallId(null)}
      />
    </Card>
  );
}
