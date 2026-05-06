import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConnectionStatus } from "./ConnectionStatus";
import { useUiStore } from "@/stores/ui-store";
import { Phone } from "lucide-react";

export function DashboardHeader({ generatedAt }: { generatedAt?: string }) {
  const range = useUiStore((s) => s.range);
  const setRange = useUiStore((s) => s.setRange);

  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary ring-1 ring-primary/30">
          <Phone className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Sales Performance
          </h1>
          <p className="text-sm text-muted-foreground">RingCentral · live</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Tabs value={range} onValueChange={(v) => setRange(v as "today" | "week")}>
          <TabsList>
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="week">7-day</TabsTrigger>
          </TabsList>
        </Tabs>
        <ConnectionStatus range={range} generatedAt={generatedAt} />
      </div>
    </header>
  );
}
