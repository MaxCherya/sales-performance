import { CheckCircle2, DollarSign, TrendingUp, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPercent } from "@/lib/format";
import { formatMoney, useCurrency } from "@/lib/money";
import type { PipelineSummary } from "@/lib/types";

export function PipelinePanel({ pipeline }: { pipeline: PipelineSummary }) {
  const currency = useCurrency();
  const formatCurrency = (n: number) => formatMoney(n, currency);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-emerald-300" />
          <CardTitle>Pipeline</CardTitle>
          <span className="text-xs text-muted-foreground">from Dynamics 365</span>
        </div>
        <span className="text-xs text-muted-foreground">
          Win rate {formatPercent(pipeline.winRate, 0)}
        </span>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Tile
            label="Open"
            value={`${pipeline.openCount} deals`}
            sub={formatCurrency(pipeline.openValue)}
            icon={<DollarSign className="h-3.5 w-3.5" />}
            accent="text-emerald-300 bg-emerald-500/10 ring-emerald-400/30"
          />
          <Tile
            label="Won"
            value={`${pipeline.wonCount} deals`}
            sub={formatCurrency(pipeline.wonValue)}
            icon={<CheckCircle2 className="h-3.5 w-3.5" />}
            accent="text-sky-300 bg-sky-500/10 ring-sky-400/30"
          />
          <Tile
            label="Lost"
            value={`${pipeline.lostCount} deals`}
            sub="—"
            icon={<XCircle className="h-3.5 w-3.5" />}
            accent="text-rose-300 bg-rose-500/10 ring-rose-400/30"
          />
        </div>

        {pipeline.topOpen.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Top open opportunities
            </div>
            <div className="overflow-hidden rounded-xl border border-white/5">
              <table className="w-full text-sm">
                <tbody>
                  {pipeline.topOpen.map((o) => (
                    <tr key={o.id} className="border-b border-white/5 last:border-0">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-foreground">{o.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {o.customerName ?? "—"}
                          {o.ownerName && ` · ${o.ownerName}`}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-foreground">
                        {formatCurrency(o.estimatedValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Tile({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-white/5 bg-white/[0.02] p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className={`rounded-md p-1 ring-1 ${accent}`}>{icon}</span>
        {label}
      </div>
      <div className="text-xl font-semibold tabular-nums text-foreground">{value}</div>
      <div className="text-[11px] text-muted-foreground">{sub}</div>
    </div>
  );
}
