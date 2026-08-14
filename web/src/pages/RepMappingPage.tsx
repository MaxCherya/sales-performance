import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Check, ChevronDown, ChevronRight, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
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
        eyebrow="Ledger"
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
        <div className="rounded-lg border border-amber-500/30 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">
          You need owner or admin access to change mappings.
        </div>
      )}

      {rematchMut.data && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          Matched {rematchMut.data.matched} rep{rematchMut.data.matched === 1 ? "" : "s"} ·{" "}
          {rematchMut.data.unmatchedRc} unmatched RC, {rematchMut.data.unmatchedMs}{" "}
          unmatched Microsoft, {rematchMut.data.unmatchedDyn} unmatched Dynamics.
        </div>
      )}

      {isLoading || !data ? (
        <Skeleton className="h-96 rounded-lg" />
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
            <thead className="border-b border-border/70 text-[0.68rem] uppercase tracking-[0.14em] text-gold-400">
              <tr>
                <th className="px-4 py-3" />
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
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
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
  const [expanded, setExpanded] = useState(false);
  const aliasCount = row.msObjectIdAliases.length + row.retiredRcExtIds.length;
  return (
    <>
      <tr className="border-b border-border/70">
        <td className="px-2 py-3 pl-4 text-center">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-md p-1 text-muted-foreground hover:bg-navy-800/70 hover:text-foreground"
            title="Aliases / retired IDs"
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            {aliasCount > 0 && (
              <span className="ml-0.5 text-[10px] font-medium text-gold-300">
                {aliasCount}
              </span>
            )}
          </button>
        </td>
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
          <span className="inline-flex items-center gap-1 text-emerald-200">
            <Check className="h-3 w-3" /> auto
          </span>
        ) : (
          <span className="text-amber-200">manual</span>
        )}
      </td>
      <td className="px-4 py-3 text-right">
        {!readOnly && (
          <button
            type="button"
            onClick={onDelete}
            title="Remove mapping"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-rose-950/40 hover:text-rose-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </td>
    </tr>
      {expanded && (
        <tr className="border-b border-border/70 bg-navy-900/50">
          <td />
          <td colSpan={6} className="px-4 py-3">
            <AliasesEditor
              row={row}
              data={data}
              readOnly={readOnly}
              onPatch={onPatch}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function AliasesEditor({
  row,
  data,
  readOnly,
  onPatch,
}: {
  row: RepMappingRow;
  data: MappingPickerData;
  readOnly: boolean;
  onPatch: (patch: Parameters<typeof updateRepMapping>[1]) => void;
}) {
  const msNameById = useMemo(() => {
    const m = new Map<string, { label: string; sub: string }>();
    for (const u of data.msUsers) {
      m.set(u.msObjectId, { label: u.displayName, sub: u.mail ?? u.upn });
    }
    return m;
  }, [data.msUsers]);
  const rcNameByExt = useMemo(() => {
    const m = new Map<string, { label: string; sub: string }>();
    for (const r of data.rcReps) m.set(r.extId, { label: r.name, sub: r.email ?? "—" });
    return m;
  }, [data.rcReps]);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <ChipList
        title="Additional Microsoft users"
        hint="Shared mailboxes or secondary accounts also owned by this rep."
        values={row.msObjectIdAliases}
        options={data.msUsers
          .filter((u) => u.msObjectId !== row.msObjectId && !row.msObjectIdAliases.includes(u.msObjectId))
          .map((u) => ({ value: u.msObjectId, label: u.displayName, sub: u.mail ?? u.upn }))}
        readOnly={readOnly}
        renderChip={(id) => {
          const info = msNameById.get(id);
          return { label: info?.label ?? id, sub: info?.sub ?? "" };
        }}
        onAdd={(id) => onPatch({ msObjectIdAliases: [...row.msObjectIdAliases, id] })}
        onRemove={(id) =>
          onPatch({
            msObjectIdAliases: row.msObjectIdAliases.filter((x) => x !== id),
          })
        }
      />
      <ChipList
        title="Retired RingCentral extensions"
        hint="Old extensions this rep used to have — historical calls still credit them."
        values={row.retiredRcExtIds}
        options={data.rcReps
          .filter((r) => r.extId !== row.rcExtId && !row.retiredRcExtIds.includes(r.extId))
          .map((r) => ({ value: r.extId, label: r.name, sub: r.email ?? "—" }))}
        readOnly={readOnly}
        renderChip={(id) => {
          const info = rcNameByExt.get(id);
          return { label: info?.label ?? `Ext ${id}`, sub: info?.sub ?? id };
        }}
        onAdd={(id) => onPatch({ retiredRcExtIds: [...row.retiredRcExtIds, id] })}
        onRemove={(id) =>
          onPatch({
            retiredRcExtIds: row.retiredRcExtIds.filter((x) => x !== id),
          })
        }
      />
    </div>
  );
}

function ChipList({
  title,
  hint,
  values,
  options,
  readOnly,
  renderChip,
  onAdd,
  onRemove,
}: {
  title: string;
  hint: string;
  values: string[];
  options: { value: string; label: string; sub: string }[];
  readOnly: boolean;
  renderChip: (id: string) => { label: string; sub: string };
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const filtered = query
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(query.toLowerCase()) ||
          o.sub.toLowerCase().includes(query.toLowerCase()),
      )
    : options;

  return (
    <div className="rounded-md border border-border/70 bg-navy-900/50 p-3">
      <div className="mb-1 flex items-center justify-between">
        <div>
          <div className="text-xs font-semibold text-foreground">{title}</div>
          <div className="text-[10px] text-muted-foreground">{hint}</div>
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="rounded-md border border-gold-500/25 bg-navy-800/70 px-2 py-1 text-[11px] font-medium text-foreground hover:border-gold-500/55 hover:bg-navy-700/80 hover:text-gold-100"
          >
            <Plus className="mr-0.5 inline h-3 w-3" />
            Add
          </button>
        )}
      </div>
      {values.length === 0 ? (
        <div className="mt-2 text-[11px] text-muted-foreground">None added.</div>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-1">
          {values.map((id) => {
            const chip = renderChip(id);
            return (
              <li
                key={id}
                className="inline-flex items-center gap-1 rounded-md border border-gold-500/40 bg-gold-950/40 px-2 py-0.5 text-[11px] text-gold-200"
                title={chip.sub}
              >
                {chip.label}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => onRemove(id)}
                    className="rounded p-0.5 hover:bg-navy-700/70"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pickerOpen && !readOnly && (
        <div className="surface-elevated mt-2 rounded-md border border-border/70 p-1.5">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…"
            className="mb-1 w-full rounded-sm border border-border/70 bg-navy-800/70 px-2 py-1 text-xs text-foreground focus:border-gold-500/55 focus:outline-none"
          />
          <div className="max-h-48 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-2 text-[11px] text-muted-foreground">
                No matches.
              </div>
            ) : (
              filtered.slice(0, 30).map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => {
                    onAdd(o.value);
                    setQuery("");
                    setPickerOpen(false);
                  }}
                  className="flex w-full flex-col items-start gap-0 rounded-sm px-2 py-1 text-left hover:bg-navy-800/70"
                >
                  <span className="text-xs text-foreground/90">{o.label}</span>
                  <span className="text-[10px] text-muted-foreground">{o.sub}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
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
      <span className="inline-flex items-center gap-1 text-xs text-amber-200">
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
          "flex w-full min-w-[160px] flex-col items-start gap-0.5 rounded-md border border-border/70 bg-navy-800/70 px-2.5 py-1.5 text-left transition-colors hover:bg-navy-700/70",
          !selected && "border-amber-500/30 bg-amber-950/40",
        )}
      >
        {selected ? (
          <>
            <span className="text-xs font-medium text-foreground/95">{selected.label}</span>
            <span className="truncate text-[10px] text-muted-foreground">{selected.sub}</span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-amber-200">
            <AlertCircle className="h-3 w-3" /> unmatched
          </span>
        )}
      </button>
      {open && (
        <div
          className="surface-elevated absolute left-0 top-full z-30 mt-1 max-h-72 w-72 overflow-y-auto rounded-md border border-border/70 p-1 text-xs"
          onMouseLeave={() => setOpen(false)}
        >
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
            className="block w-full rounded px-2 py-1 text-left text-muted-foreground hover:bg-navy-800/70"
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
                "block w-full rounded px-2 py-1.5 text-left transition-colors hover:bg-navy-800/70",
                o.value === current && "border border-gold-500/40 bg-gold-950/40 text-gold-200",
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
