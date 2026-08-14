import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// A single KPI number tile — one row of the ledger.
// - Slim gold eyebrow at the top
// - Icon sits in a small navy well on the right
// - Number is set in the display face (Fraunces) at large size
// - Subtle 2px progress rail for benchmarked metrics
// - Tone colours the progress rail only; the tile chrome stays neutral
export function KpiTile({
  label,
  value,
  icon,
  tone = "default",
  subtitle,
  progress,
  badge,
}: {
  label: string;
  value: string;
  icon?: ReactNode;
  tone?: "default" | "primary" | "success" | "warning" | "danger" | "info";
  subtitle?: string;
  progress?: number;
  badge?: ReactNode;
}) {
  const railTone = {
    default: "bg-navy-500/70",
    primary: "bg-gold-500/80",
    success: "bg-emerald-400/70",
    warning: "bg-amber-400/70",
    danger: "bg-rose-400/70",
    info: "bg-sky-400/70",
  }[tone];

  return (
    <div
      className={cn(
        "surface-card group relative flex h-full flex-col justify-between overflow-hidden rounded-lg border border-border/70 p-5 transition-colors",
        "hover:border-gold-500/40",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="eyebrow">{label}</div>
          {badge && <div>{badge}</div>}
        </div>
        {icon && (
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-sm border border-border/60 bg-navy-900/60 text-gold-400/80">
            {icon}
          </div>
        )}
      </div>
      <div className="mt-5">
        <div className="ledger-num text-[2rem] text-foreground">{value}</div>
        {subtitle && (
          <div className="mt-1.5 text-[0.7rem] text-muted-foreground">
            {subtitle}
          </div>
        )}
      </div>
      {progress !== undefined && (
        <div className="mt-4 h-[2px] w-full overflow-hidden rounded-full bg-navy-900/60">
          <div
            className={cn("h-full transition-all", railTone)}
            style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
