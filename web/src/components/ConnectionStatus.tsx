import { useEffect, useState } from "react";
import { useHealth } from "@/hooks/use-stats";
import { cn } from "@/lib/utils";
import type { TimeRange } from "@/stores/ui-store";

type Tone = "green" | "amber" | "red";

function ageMs(updatedFrom: string | undefined): number | null {
  if (!updatedFrom) return null;
  const t = new Date(updatedFrom).getTime();
  if (!Number.isFinite(t)) return null;
  return Date.now() - t;
}

export function ConnectionStatus({
  range,
  generatedAt,
}: {
  range: TimeRange;
  generatedAt?: string;
}) {
  const { data: health } = useHealth();
  const [, force] = useState(0);

  useEffect(() => {
    const id = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const cacheAge = ageMs(generatedAt) ?? health?.cacheAgeMs?.[range] ?? null;

  let tone: Tone = "amber";
  let text = "Warming up";
  if (health) {
    if (!health.tokenValid) {
      tone = "red";
      text = "Auth failed";
    } else if (health.errorCount > 0 && cacheAge !== null && cacheAge > 180_000) {
      tone = "red";
      text = `Errors · cache ${Math.round(cacheAge / 1000)}s old`;
    } else if (cacheAge !== null) {
      const sec = Math.round(cacheAge / 1000);
      if (sec < 90) tone = "green";
      else if (sec < 180) tone = "amber";
      else tone = "red";
      text = `Updated ${sec}s ago`;
    }
  }

  const dotColor =
    tone === "green"
      ? "bg-emerald-400"
      : tone === "amber"
        ? "bg-amber-400"
        : "bg-rose-500";

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-white/5 bg-card/60 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-sm">
      <span className="relative flex h-2 w-2">
        <span
          className={cn(
            "absolute inline-flex h-full w-full rounded-full opacity-75",
            dotColor,
            tone === "green" && "animate-ping",
          )}
        />
        <span className={cn("relative inline-flex h-2 w-2 rounded-full", dotColor)} />
      </span>
      <span className="font-medium text-foreground/80">{text}</span>
    </div>
  );
}
