import { AnimatedCounter } from "./AnimatedCounter";
import { MetricInfo, type MetricKey } from "./MetricInfo";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface Props {
  label: string;
  value: number;
  icon: LucideIcon;
  formatter?: (n: number) => string;
  accent?: "primary" | "violet" | "amber" | "rose" | "sky" | "teal";
  subtitle?: string;
  metricKey?: MetricKey;
}

// Semantic colour of the icon well — the tile itself stays neutral navy so
// twelve tiles side by side never look like a rainbow.
const iconTone: Record<NonNullable<Props["accent"]>, string> = {
  primary: "text-gold-400",
  violet: "text-violet-300",
  amber: "text-amber-300",
  rose: "text-rose-300",
  sky: "text-sky-300",
  teal: "text-teal-300",
};

export function KpiCard({
  label,
  value,
  icon: Icon,
  formatter,
  accent = "primary",
  subtitle,
  metricKey,
}: Props) {
  return (
    <div className="surface-card relative overflow-hidden rounded-lg border border-border/70 p-5 transition-colors hover:border-gold-500/40">
      <div className="flex items-center justify-between">
        <span className="eyebrow flex items-center gap-1.5">
          {label}
          {metricKey && <MetricInfo metricKey={metricKey} />}
        </span>
        <span
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-sm border border-border/60 bg-navy-900/60",
            iconTone[accent],
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className="mt-4 flex items-baseline gap-2">
        <AnimatedCounter
          value={value}
          formatter={formatter}
          className="ledger-num text-[1.85rem] text-foreground"
        />
      </div>
      {subtitle && (
        <p className="mt-1.5 text-[0.72rem] text-muted-foreground">{subtitle}</p>
      )}
    </div>
  );
}
