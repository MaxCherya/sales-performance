import { Card } from "@/components/ui/card";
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

const accents: Record<NonNullable<Props["accent"]>, string> = {
  primary: "from-emerald-500/20 via-emerald-500/5 to-transparent text-emerald-300",
  violet: "from-violet-500/20 via-violet-500/5 to-transparent text-violet-300",
  amber: "from-amber-500/20 via-amber-500/5 to-transparent text-amber-300",
  rose: "from-rose-500/20 via-rose-500/5 to-transparent text-rose-300",
  sky: "from-sky-500/20 via-sky-500/5 to-transparent text-sky-300",
  teal: "from-teal-500/20 via-teal-500/5 to-transparent text-teal-300",
};

export function KpiCard({ label, value, icon: Icon, formatter, accent = "primary", subtitle, metricKey }: Props) {
  const accentClass = accents[accent];
  return (
    <Card className="relative overflow-hidden">
      <div
        className={cn(
          "pointer-events-none absolute inset-0 -z-0 bg-gradient-to-br opacity-80",
          accentClass,
        )}
      />
      <div className="relative flex flex-col gap-2 p-5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            {label}
            {metricKey && <MetricInfo metricKey={metricKey} />}
          </span>
          <span className={cn("rounded-md p-1.5 ring-1 ring-white/10", accentClass)}>
            <Icon className="h-4 w-4" />
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <AnimatedCounter
            value={value}
            formatter={formatter}
            className="text-3xl font-semibold tracking-tight text-foreground tabular-nums"
          />
        </div>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
    </Card>
  );
}
