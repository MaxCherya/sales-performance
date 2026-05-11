import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Check, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "./IntegrationsPage";
import {
  autoRematchReps,
  deleteRepMapping,
  fetchRepMapping,
  updateRepMapping,
  type MappingPickerData,
  type RepMappingRow,
} from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

export function RepMappingPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "owner" || me?.role === "admin";
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["rep-mapping"],
    queryFn: fetchRepMapping,
  });

  const rematchMut = useMutation({
    mutationFn: autoRematchReps,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rep-mapping"] }),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Rep Mapping"
        subtitle="Link each rep's RingCentral extension to their Microsoft 365 user and Dynamics CRM user. Auto-matched by email — adjust manually below."
        actions={
          isAdmin ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => rematchMut.mutate()}
              disabled={rematchMut.isPending}
            >
              {rematchMut.isPending ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="mr-1 h-3 w-3" />
              )}
              Auto-rematch
            </Button>
          ) : undefined
        }
      />

      {!isAdmin && (
        <div className="rounded-xl border border-amber-400/20 bg-amber-500/[0.05] px-4 py-3 text-sm text-amber-200">
          You need owner or admin access to change mappings.
        </div>
      )}

      {rematchMut.data && (
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.05] px-4 py-3 text-sm text-emerald-200">
          Matched {rematchMut.data.matched} rep{rematchMut.data.matched === 1 ? "" : "s"} ·{" "}
          {rematchMut.data.unmatchedRc} unmatched RC, {rematchMut.data.unmatchedMs}{" "}
          unmatched Microsoft, {rematchMut.data.unmatchedDyn} unmatched Dynamics.
        </div>
      )}

      {isLoading || !data ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : (
        <MappingTable data={data} readOnly={!isAdmin} />
      )}
    </div>
  );
}

function MappingTable({
  data,
  readOnly,
}: {
  data: MappingPickerData;
  readOnly: boolean;
}) {
  const qc = useQueryClient();

  // Sort: rows with the most blanks first, so you triage gaps from the top.
  const rows = useMemo(() => {
    return [...data.mappings].sort((a, b) => {
      const blanksA = (a.rcExtId ? 0 : 1) + (a.msObjectId ? 0 : 1) + (a.dynamicsSystemUserId ? 0 : 1);
      const blanksB = (b.rcExtId ? 0 : 1) + (b.msObjectId ? 0 : 1) + (b.dynamicsSystemUserId ? 0 : 1);
      if (blanksA !== blanksB) return blanksB - blanksA;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [data.mappings]);

  const updateMut = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof updateRepMapping>[1] }) =>
      updateRepMapping(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rep-mapping"] }),
  });

  const deleteMut = useMutation({
    mutationFn: deleteRepMapping,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rep-mapping"] }),
  });

  return (
    <Card className="overflow-hidden">
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-white/5 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Display name</th>
                <th className="px-4 py-3 text-left font-medium">RingCentral</th>
                <th className="px-4 py-3 text-left font-medium">Microsoft</th>
                <th className="px-4 py-3 text-left font-medium">Dynamics</th>
                <th className="px-4 py-3 text-left font-medium">Source</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No mappings yet. Connect Microsoft 365 + Dynamics and click "Auto-rematch".
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <MappingRow
                    key={row.id}
                    row={row}
                    data={data}
                    readOnly={readOnly}
                    onPatch={(patch) => updateMut.mutate({ id: row.id, patch })}
                    onDelete={() => deleteMut.mutate(row.id)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function MappingRow({
  row,
  data,
  readOnly,
  onPatch,
  onDelete,
}: {
  row: RepMappingRow;
  data: MappingPickerData;
  readOnly: boolean;
  onPatch: (patch: Parameters<typeof updateRepMapping>[1]) => void;
  onDelete: () => void;
}) {
  return (
    <tr className="border-b border-white/5 last:border-0">
      <td className="px-4 py-3">
        <div className="font-medium text-foreground">{row.displayName}</div>
        {row.email && <div className="text-[11px] text-muted-foreground">{row.email}</div>}
      </td>
      <td className="px-4 py-3">
        <PickerCell
          current={row.rcExtId}
          options={data.rcReps.map((r) => ({ value: r.extId, label: r.name, sub: r.email ?? "—" }))}
          onChange={(v) => onPatch({ rcExtId: v })}
          readOnly={readOnly}
        />
      </td>
      <td className="px-4 py-3">
        <PickerCell
          current={row.msObjectId}
          options={data.msUsers.map((u) => ({
            value: u.msObjectId,
            label: u.displayName,
            sub: u.mail ?? u.upn,
          }))}
          onChange={(v) => onPatch({ msObjectId: v })}
          readOnly={readOnly}
        />
      </td>
      <td className="px-4 py-3">
        <PickerCell
          current={row.dynamicsSystemUserId}
          options={data.dynUsers.map((u) => ({
            value: u.dynamicsSystemUserId,
            label: u.fullName ?? u.email ?? u.dynamicsSystemUserId,
            sub: u.email ?? "—",
          }))}
          onChange={(v) => onPatch({ dynamicsSystemUserId: v })}
          readOnly={readOnly}
        />
      </td>
      <td className="px-4 py-3 text-xs">
        {row.autoMatched ? (
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <Check className="h-3 w-3" /> auto
          </span>
        ) : (
          <span className="text-amber-300">manual</span>
        )}
      </td>
      <td className="px-4 py-3 text-right">
        {!readOnly && (
          <button
            type="button"
            onClick={onDelete}
            title="Remove mapping"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </td>
    </tr>
  );
}

function PickerCell({
  current,
  options,
  onChange,
  readOnly,
}: {
  current: string | null;
  options: { value: string; label: string; sub: string }[];
  onChange: (value: string | null) => void;
  readOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === current);

  if (readOnly) {
    return selected ? (
      <div className="text-xs">
        <div className="font-medium text-foreground/90">{selected.label}</div>
        <div className="text-muted-foreground">{selected.sub}</div>
      </div>
    ) : (
      <span className="inline-flex items-center gap-1 text-xs text-amber-300">
        <AlertCircle className="h-3 w-3" /> unmatched
      </span>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full min-w-[160px] flex-col items-start gap-0.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-left transition-colors hover:bg-white/[0.08]",
          !selected && "border-amber-400/30 bg-amber-500/[0.05]",
        )}
      >
        {selected ? (
          <>
            <span className="text-xs font-medium text-foreground/95">{selected.label}</span>
            <span className="truncate text-[10px] text-muted-foreground">{selected.sub}</span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-amber-300">
            <AlertCircle className="h-3 w-3" /> unmatched
          </span>
        )}
      </button>
      {open && (
        <div
          className="absolute left-0 top-full z-30 mt-1 max-h-72 w-72 overflow-y-auto rounded-md border border-white/10 bg-card/95 p-1 text-xs shadow-xl backdrop-blur-xl"
          onMouseLeave={() => setOpen(false)}
        >
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
            className="block w-full rounded px-2 py-1 text-left text-muted-foreground hover:bg-white/5"
          >
            (unlink)
          </button>
          {options.map((o) => (
            <button
              type="button"
              key={o.value}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
              className={cn(
                "block w-full rounded px-2 py-1.5 text-left transition-colors hover:bg-white/5",
                o.value === current && "bg-emerald-500/15 text-emerald-200",
              )}
            >
              <div className="font-medium text-foreground/95">{o.label}</div>
              <div className="text-[10px] text-muted-foreground">{o.sub}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
