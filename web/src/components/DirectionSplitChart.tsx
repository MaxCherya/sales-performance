import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PieChart as PieIcon } from "lucide-react";
import type { AggregatedStats } from "@/lib/types";

const COLORS = {
  Outbound: "#34d399",
  Inbound: "#a78bfa",
  Missed: "#fb7185",
};

export function DirectionSplitChart({ stats }: { stats: AggregatedStats }) {
  const data = [
    { name: "Outbound", value: stats.totals.outbound },
    { name: "Inbound", value: stats.totals.inbound - stats.totals.missed },
    { name: "Missed", value: stats.totals.missed },
  ].filter((d) => d.value > 0);

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center gap-2">
        <PieIcon className="h-4 w-4 text-violet-300" />
        <CardTitle>Direction split</CardTitle>
      </CardHeader>
      <CardContent className="flex h-[260px] flex-col items-center justify-center">
        {data.length === 0 ? (
          <div className="text-sm text-muted-foreground">No calls yet</div>
        ) : (
          <>
            <ResponsiveContainer width="100%" height="70%">
              <PieChart>
                <Pie
                  data={data}
                  innerRadius={45}
                  outerRadius={75}
                  paddingAngle={3}
                  dataKey="value"
                  stroke="none"
                >
                  {data.map((entry) => (
                    <Cell key={entry.name} fill={COLORS[entry.name as keyof typeof COLORS]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="grid w-full grid-cols-3 gap-2 text-center text-xs">
              {data.map((d) => (
                <div key={d.name} className="rounded-md bg-navy-800/70 py-1.5">
                  <div className="ledger-num text-[1.85rem] text-foreground">{d.value}</div>
                  <div className="text-muted-foreground">{d.name}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
