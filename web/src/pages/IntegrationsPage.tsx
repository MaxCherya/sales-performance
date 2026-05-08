import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PlugZap,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  connectRingCentral,
  disconnectRingCentral,
  listIntegrations,
  type IntegrationRow,
} from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

export function IntegrationsPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "owner" || me?.role === "admin";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Integrations"
        subtitle="Connect external systems. Tokens are encrypted with AES-256-GCM at rest."
      />

      {!isAdmin && (
        <div className="rounded-xl border border-amber-400/20 bg-amber-500/[0.05] px-4 py-3 text-sm text-amber-200">
          You need owner or admin access to change integrations.
        </div>
      )}

      <RingCentralCard readOnly={!isAdmin} />
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

function RingCentralCard({ readOnly }: { readOnly: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["integrations"],
    queryFn: listIntegrations,
  });
  const rc = data?.integrations.find((i) => i.provider === "RINGCENTRAL") ?? null;

  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!rc || rc.status === "DISCONNECTED") setEditing(true);
    else setEditing(false);
  }, [rc]);

  const disconnectMut = useMutation({
    mutationFn: disconnectRingCentral,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integrations"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    },
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/30">
          <PlugZap className="h-5 w-5 text-emerald-300" />
        </div>
        <div className="flex-1">
          <CardTitle>RingCentral</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            JWT bearer auth · Heavy tier (10 req/min)
          </p>
        </div>
        {rc && <StatusBadge status={rc.status} />}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="text-xs text-muted-foreground">Loading…</div>
        ) : rc && !editing ? (
          <ConnectedView
            integration={rc}
            onEdit={() => setEditing(true)}
            onDisconnect={() => disconnectMut.mutate()}
            disconnecting={disconnectMut.isPending}
            readOnly={readOnly}
          />
        ) : (
          <ConnectForm onConnected={() => setEditing(false)} readOnly={readOnly} />
        )}

        {disconnectMut.error && (
          <div className="mt-3 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {disconnectMut.error instanceof Error
              ? disconnectMut.error.message
              : "Disconnect failed"}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: IntegrationRow["status"] }) {
  if (status === "CONNECTED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-emerald-200">
        <CheckCircle2 className="h-3 w-3" />
        connected
      </span>
    );
  }
  if (status === "ERROR") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/20 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-rose-200">
        <AlertTriangle className="h-3 w-3" />
        error
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
      disconnected
    </span>
  );
}

function ConnectedView({
  integration,
  onEdit,
  onDisconnect,
  disconnecting,
  readOnly,
}: {
  integration: IntegrationRow;
  onEdit: () => void;
  onDisconnect: () => void;
  disconnecting: boolean;
  readOnly: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-4 text-xs">
        <div>
          <div className="text-muted-foreground">Last sync</div>
          <div className="mt-0.5 font-medium text-foreground">
            {integration.lastSyncedAt
              ? new Date(integration.lastSyncedAt).toLocaleString()
              : "—"}
          </div>
        </div>
        <div>
          <div className="text-muted-foreground">Connected on</div>
          <div className="mt-0.5 font-medium text-foreground">
            {new Date(integration.createdAt).toLocaleDateString()}
          </div>
        </div>
      </div>
      {integration.lastError && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          Last error: {integration.lastError}
        </div>
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onEdit}>
            Update credentials
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={onDisconnect}
            disabled={disconnecting}
          >
            {disconnecting && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
            <Trash2 className="mr-1 h-3 w-3" />
            Disconnect
          </Button>
        </div>
      )}
    </div>
  );
}

function ConnectForm({
  onConnected,
  readOnly,
}: {
  onConnected: () => void;
  readOnly: boolean;
}) {
  const qc = useQueryClient();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [jwt, setJwt] = useState("");
  const [server, setServer] = useState("https://platform.ringcentral.com");
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: connectRingCentral,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integrations"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      onConnected();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Connection failed");
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mut.mutate({ clientId, clientSecret, jwt, server });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field
        label="Client ID"
        value={clientId}
        onChange={setClientId}
        required
        disabled={readOnly}
        placeholder="d3xxxxxxxxxxxxxxxxxxxxxxx"
      />
      <Field
        label="Client Secret"
        value={clientSecret}
        onChange={setClientSecret}
        required
        disabled={readOnly}
        placeholder="••••••••••••"
        type="password"
      />
      <Field
        label="JWT Bearer Token"
        value={jwt}
        onChange={setJwt}
        required
        disabled={readOnly}
        placeholder="eyJ..."
        type="password"
        textarea
      />
      <Field
        label="API Server"
        value={server}
        onChange={setServer}
        disabled={readOnly}
        placeholder="https://platform.ringcentral.com"
      />

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!readOnly && (
        <div className="flex justify-end pt-1">
          <Button type="submit" disabled={mut.isPending}>
            {mut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Test &amp; connect
          </Button>
        </div>
      )}

      <div className="text-[11px] text-muted-foreground">
        Credentials are tested against RingCentral before saving, then encrypted
        with AES-256-GCM at rest.
      </div>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  required,
  disabled,
  placeholder,
  type = "text",
  textarea,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  type?: string;
  textarea?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </span>
      {textarea ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          rows={3}
          className={cn(
            "w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-emerald-400/40 focus:bg-white/[0.07] disabled:opacity-50",
          )}
        />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-emerald-400/40 focus:bg-white/[0.07] disabled:opacity-50"
        />
      )}
    </label>
  );
}
