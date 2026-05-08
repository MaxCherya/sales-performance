import { useMemo, useState, type FormEvent } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  Tv,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  createTvToken,
  fetchGroups,
  listTvTokens,
  revokeTvToken,
  type TvTokenRow,
} from "@/lib/api";
import type { Group, GroupColor } from "@/lib/types";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";
import { PageHeader } from "./IntegrationsPage";

const GROUP_TONE: Record<GroupColor, string> = {
  emerald: "bg-emerald-500/15 text-emerald-200 border-emerald-400/20",
  violet: "bg-violet-500/15 text-violet-200 border-violet-400/20",
  amber: "bg-amber-500/15 text-amber-200 border-amber-400/20",
  sky: "bg-sky-500/15 text-sky-200 border-sky-400/20",
  rose: "bg-rose-500/15 text-rose-200 border-rose-400/20",
  teal: "bg-teal-500/15 text-teal-200 border-teal-400/20",
};

export function TvSettingsPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "owner" || me?.role === "admin";
  const [createOpen, setCreateOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["tv", "tokens"],
    queryFn: listTvTokens,
    enabled: isAdmin,
  });

  const { data: groupsDoc } = useQuery({
    queryKey: ["groups"],
    queryFn: fetchGroups,
    enabled: isAdmin,
  });
  const groupsById = useMemo(() => {
    const m = new Map<string, Group>();
    for (const g of groupsDoc?.groups ?? []) m.set(g.id, g);
    return m;
  }, [groupsDoc]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="TV Mode"
        subtitle="Generate share links to display this dashboard on an office TV. No login required for the TV — links can be revoked anytime."
        actions={
          isAdmin ? (
            <Button onClick={() => setCreateOpen(true)} size="sm">
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New TV link
            </Button>
          ) : null
        }
      />

      {!isAdmin && (
        <div className="rounded-xl border border-amber-400/20 bg-amber-500/[0.05] px-4 py-3 text-sm text-amber-200">
          Only owners and admins can manage TV links.
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <Tv className="h-4 w-4 text-emerald-300" />
          <CardTitle>Active links</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-xs text-muted-foreground">Loading…</div>
          ) : !data?.tokens.length ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center text-sm text-muted-foreground">
              No TV links yet. Create one to display this dashboard on a
              shared screen.
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {data.tokens.map((t) => (
                <TokenRow
                  key={t.id}
                  token={t}
                  canEdit={isAdmin}
                  groupsById={groupsById}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <AnimatePresence>
        {createOpen && (
          <CreateTokenModal
            onClose={() => setCreateOpen(false)}
            groups={groupsDoc?.groups ?? []}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function TokenRow({
  token,
  canEdit,
  groupsById,
}: {
  token: TvTokenRow;
  canEdit: boolean;
  groupsById: Map<string, Group>;
}) {
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/tv/${token.token}`;

  const revokeMut = useMutation({
    mutationFn: () => revokeTvToken(token.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tv", "tokens"] }),
  });

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const isRevoked = !!token.revokedAt;
  const isExpired = !!token.expiresAt && new Date(token.expiresAt) < new Date();
  const inactive = isRevoked || isExpired;

  return (
    <div className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className="text-sm font-medium text-foreground">{token.name}</div>
          {isRevoked && (
            <span className="rounded-full border border-rose-400/20 bg-rose-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-rose-200">
              revoked
            </span>
          )}
          {isExpired && !isRevoked && (
            <span className="rounded-full border border-amber-400/20 bg-amber-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-amber-200">
              expired
            </span>
          )}
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
          <code className="truncate font-mono">{url}</code>
        </div>
        {token.groupIds.length > 0 ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Users className="h-3 w-3 text-muted-foreground" />
            {token.groupIds.map((id) => {
              const g = groupsById.get(id);
              if (!g) {
                return (
                  <span
                    key={id}
                    className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-muted-foreground"
                  >
                    deleted group
                  </span>
                );
              }
              return (
                <span
                  key={id}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                    GROUP_TONE[g.color],
                  )}
                >
                  {g.name}
                </span>
              );
            })}
          </div>
        ) : (
          <div className="mt-1 text-[11px] text-muted-foreground">
            Whole team · all reps visible
          </div>
        )}
        <div className="mt-1 text-[11px] text-muted-foreground">
          {token.expiresAt
            ? `Expires ${new Date(token.expiresAt).toLocaleDateString()}`
            : "Never expires"}
          {token.lastUsedAt && (
            <>
              {" "}· last used {new Date(token.lastUsedAt).toLocaleString()}
            </>
          )}
          {token.createdBy && <> · created by {token.createdBy.email}</>}
        </div>
      </div>
      {!inactive && (
        <>
          <Button variant="outline" size="sm" onClick={copy}>
            {copied ? (
              <>
                <Check className="mr-1 h-3 w-3 text-emerald-300" />
                Copied
              </>
            ) : (
              <>
                <Copy className="mr-1 h-3 w-3" />
                Copy link
              </>
            )}
          </Button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-white/10 bg-white/5 px-3 text-xs font-medium text-foreground/85 transition-colors hover:bg-white/10"
          >
            <ExternalLink className="h-3 w-3" />
            Open
          </a>
        </>
      )}
      {canEdit && !inactive && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            if (confirm(`Revoke "${token.name}"? The TV will go dark.`)) {
              revokeMut.mutate();
            }
          }}
          disabled={revokeMut.isPending}
        >
          {revokeMut.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5 text-rose-300" />
          )}
        </Button>
      )}
    </div>
  );
}

function CreateTokenModal({
  onClose,
  groups,
}: {
  onClose: () => void;
  groups: Group[];
}) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState<number | "">(90);
  const [scope, setScope] = useState<"all" | "groups">("all");
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [created, setCreated] = useState<TvTokenRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: () =>
      createTvToken({
        name,
        expiresInDays: expiresInDays === "" ? undefined : Number(expiresInDays),
        groupIds:
          scope === "groups" ? Array.from(selectedGroupIds) : undefined,
      }),
    onSuccess: (t) => {
      setCreated(t);
      qc.invalidateQueries({ queryKey: ["tv", "tokens"] });
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Create failed"),
  });

  function toggleGroup(id: string) {
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (scope === "groups" && selectedGroupIds.size === 0) {
      setError("Pick at least one group, or switch to whole team.");
      return;
    }
    mut.mutate();
  }

  const url = created ? `${window.location.origin}/tv/${created.token}` : null;

  return (
    <>
      <motion.div
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="fixed inset-0 z-50 flex items-center justify-center px-4"
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-2xl border border-white/10 bg-card/95 p-5 shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-4 flex items-center justify-between">
            <div className="text-sm font-semibold text-foreground">
              {created ? "TV link ready" : "Create TV link"}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground hover:bg-white/5 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {created && url ? (
            <div className="space-y-3">
              <div className="text-xs text-muted-foreground">
                Open this URL on the TV. Anyone with the link can view your
                dashboard until the link is revoked.
              </div>
              <div className="rounded-md border border-white/10 bg-white/5 p-3">
                <code className="block break-all font-mono text-xs text-emerald-200">
                  {url}
                </code>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => navigator.clipboard.writeText(url)}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy
                </Button>
                <Button onClick={onClose}>Done</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  Name (e.g. "Main office TV")
                </span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Main office TV"
                  className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-emerald-400/40"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  Expires in (days)
                </span>
                <select
                  value={expiresInDays === "" ? "" : String(expiresInDays)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setExpiresInDays(v === "" ? "" : Number(v));
                  }}
                  className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-foreground outline-none focus:border-emerald-400/40"
                >
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                  <option value="180">180 days</option>
                  <option value="365">365 days</option>
                  <option value="">Never (use cautiously)</option>
                </select>
              </label>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Who shows up on this TV?
                </span>
                <div className="flex gap-1 rounded-lg bg-white/5 p-1 text-xs">
                  {(
                    [
                      { v: "all", label: "Whole team" },
                      { v: "groups", label: "Specific groups" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setScope(opt.v)}
                      className={cn(
                        "flex-1 rounded-md px-3 py-1.5 font-medium transition-colors",
                        scope === opt.v
                          ? "bg-emerald-500/15 text-emerald-200"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {scope === "groups" && (
                  <div className="mt-2 space-y-1.5 rounded-lg border border-white/5 bg-white/[0.02] p-2">
                    {groups.length === 0 ? (
                      <div className="px-2 py-3 text-center text-[11px] text-muted-foreground">
                        No groups defined yet. Create groups on the dashboard
                        first, then come back to scope a TV link to them.
                      </div>
                    ) : (
                      groups.map((g) => {
                        const selected = selectedGroupIds.has(g.id);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => toggleGroup(g.id)}
                            className={cn(
                              "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors",
                              selected
                                ? GROUP_TONE[g.color]
                                : "border-white/5 bg-white/[0.02] text-foreground/80 hover:bg-white/5",
                            )}
                          >
                            <span className="flex items-center gap-2">
                              <span
                                className={cn(
                                  "h-2 w-2 rounded-full",
                                  selected ? "bg-current" : "bg-white/30",
                                )}
                              />
                              <span className="font-medium">{g.name}</span>
                              <span className="text-[10px] opacity-70">
                                {g.memberExtIds.length}{" "}
                                {g.memberExtIds.length === 1 ? "rep" : "reps"}
                              </span>
                            </span>
                            {selected && <Check className="h-3.5 w-3.5" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
              {error && (
                <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={mut.isPending}>
                  {mut.isPending && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Create link
                </Button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </>
  );
}
