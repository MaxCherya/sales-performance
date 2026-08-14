import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PlugZap,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  connectMicrosoft,
  connectRingCentral,
  disconnectMicrosoft,
  disconnectRingCentral,
  fetchMicrosoftStatus,
  listIntegrations,
  triggerMicrosoftSync,
  type IntegrationRow,
  type MicrosoftStatus,
} from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

export function IntegrationsPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "owner" || me?.role === "admin";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Integrations"
        title="External Systems"
        subtitle="Connect external systems. Tokens are encrypted with AES-256-GCM at rest."
      />

      {!isAdmin && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">
          You need owner or admin access to change integrations.
        </div>
      )}

      <RingCentralCard readOnly={!isAdmin} />
      <MicrosoftCard readOnly={!isAdmin} />
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border/60 pb-6">
      <div>
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="font-display text-[2rem] font-normal leading-tight tracking-tight text-foreground">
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

  const connected = rc?.status === "CONNECTED";

  return (
    <Card className={cn(connected && "border-emerald-500/30 bg-emerald-950/30")}>
      <CardHeader className="flex flex-row items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-gold-500/40 bg-navy-900/60">
          <PlugZap className="h-5 w-5 text-gold-300" />
        </div>
        <div className="flex-1">
          <CardTitle className="font-display text-[1.05rem] font-normal tracking-tight">RingCentral</CardTitle>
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
          <div className="mt-3 rounded-md border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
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
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-950/40 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-emerald-200">
        <CheckCircle2 className="h-3 w-3" />
        connected
      </span>
    );
  }
  if (status === "ERROR") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-950/40 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-rose-200">
        <AlertTriangle className="h-3 w-3" />
        error
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-navy-800/70 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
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
      <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-navy-900/50 p-4 text-xs">
        <div>
          <div className="eyebrow">Last sync</div>
          <div className="mt-1 font-medium text-foreground">
            {integration.lastSyncedAt
              ? new Date(integration.lastSyncedAt).toLocaleString()
              : "—"}
          </div>
        </div>
        <div>
          <div className="eyebrow">Connected on</div>
          <div className="mt-1 font-medium text-foreground">
            {new Date(integration.createdAt).toLocaleDateString()}
          </div>
        </div>
      </div>
      {integration.lastError && (
        <div className="rounded-md border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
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
        <div className="rounded-md border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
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
            "w-full rounded-md border border-border/70 bg-navy-800/70 px-3 py-2 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-gold-500/55 focus:bg-navy-700/70 disabled:opacity-50",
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
          className="w-full rounded-md border border-border/70 bg-navy-800/70 px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-gold-500/55 focus:bg-navy-700/70 disabled:opacity-50"
        />
      )}
    </label>
  );
}

// ─── Microsoft 365 + Dynamics ────────────────────────────────────────────────

function MicrosoftCard({ readOnly }: { readOnly: boolean }) {
  const qc = useQueryClient();
  const { data: status, isLoading } = useQuery({
    queryKey: ["ms-status"],
    queryFn: fetchMicrosoftStatus,
    refetchInterval: 30_000,
  });
  const ms = status?.integration ?? null;

  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!ms || ms.status === "DISCONNECTED") setEditing(true);
    else setEditing(false);
  }, [ms]);

  const disconnectMut = useMutation({
    mutationFn: disconnectMicrosoft,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integrations"] });
      qc.invalidateQueries({ queryKey: ["ms-status"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    },
  });

  const syncMut = useMutation({
    mutationFn: triggerMicrosoftSync,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ms-status"] });
    },
  });

  const connected = ms?.status === "CONNECTED";

  return (
    <Card className={cn(connected && "border-emerald-500/30 bg-emerald-950/30")}>
      <CardHeader className="flex flex-row items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-gold-500/40 bg-navy-900/60">
          <PlugZap className="h-5 w-5 text-gold-300" />
        </div>
        <div className="flex-1">
          <CardTitle className="font-display text-[1.05rem] font-normal tracking-tight">Microsoft 365 + Dynamics</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            App-only · meetings, email counts, CRM activities &amp; pipeline
          </p>
        </div>
        {ms && <StatusBadge status={ms.status} />}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="text-xs text-muted-foreground">Loading…</div>
        ) : ms && !editing ? (
          <MicrosoftConnectedView
            status={status!}
            onEdit={() => setEditing(true)}
            onDisconnect={() => disconnectMut.mutate()}
            onSync={() => syncMut.mutate()}
            disconnecting={disconnectMut.isPending}
            syncing={syncMut.isPending}
            readOnly={readOnly}
          />
        ) : (
          <MicrosoftConnectForm onConnected={() => setEditing(false)} readOnly={readOnly} />
        )}

        {disconnectMut.error && (
          <div className="mt-3 rounded-md border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {disconnectMut.error instanceof Error
              ? disconnectMut.error.message
              : "Disconnect failed"}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MicrosoftConnectedView({
  status,
  onEdit,
  onDisconnect,
  onSync,
  disconnecting,
  syncing,
  readOnly,
}: {
  status: MicrosoftStatus;
  onEdit: () => void;
  onDisconnect: () => void;
  onSync: () => void;
  disconnecting: boolean;
  syncing: boolean;
  readOnly: boolean;
}) {
  const i = status.integration!;
  const lastSync = i.metadata.lastSync ?? {};
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-navy-900/50 p-4 text-xs sm:grid-cols-3">
        <div>
          <div className="eyebrow">Dynamics URL</div>
          <div
            className="mt-1 truncate font-medium text-foreground"
            title={String(i.metadata.dynamicsUrl ?? "")}
          >
            {(i.metadata.dynamicsUrl as string | undefined)?.replace(/^https?:\/\//, "") ?? "—"}
          </div>
        </div>
        <div>
          <div className="eyebrow">Last sync</div>
          <div className="mt-1 font-medium text-foreground">
            {i.lastSyncedAt ? new Date(i.lastSyncedAt).toLocaleString() : "—"}
          </div>
        </div>
        <div>
          <div className="eyebrow">Connected on</div>
          <div className="mt-1 font-medium text-foreground">
            {new Date(i.createdAt).toLocaleDateString()}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-navy-900/50 p-4 text-xs sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Users" value={status.counts.microsoftUsers} />
        <Stat label="Meetings" value={status.counts.meetings} />
        <Stat label="Email days" value={status.counts.emailDays} />
        <Stat label="Activities" value={status.counts.dynamicsActivities} />
        <Stat label="Opportunities" value={status.counts.dynamicsOpportunities} />
        <Stat label="Contacts" value={status.counts.dynamicsContacts} />
        <Stat label="Accounts" value={status.counts.dynamicsAccounts} />
        <Stat label="CRM users" value={status.counts.dynamicsSystemUsers} />
        <Stat label="Phone idx." value={status.counts.phoneIndexEntries} />
      </div>

      {Object.keys(lastSync).length > 0 && (
        <div className="rounded-lg border border-border/70 bg-navy-900/50 p-3 text-[11px] text-muted-foreground">
          <div className="eyebrow">Sync timestamps</div>
          <div className="mt-1.5 grid grid-cols-3 gap-x-3 gap-y-0.5">
            {Object.entries(lastSync).map(([key, value]) => (
              <div key={key}>
                <span className="text-muted-foreground/70">{key}:</span>{" "}
                <span className="text-foreground/90">
                  {new Date(value).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {i.lastError && (
        <div className="rounded-md border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
          Last error: {i.lastError}
        </div>
      )}

      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onSync} disabled={syncing}>
            {syncing ? (
              <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            ) : (
              <RefreshCw className="mr-1 h-3 w-3" />
            )}
            Sync now
          </Button>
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

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div className="mt-1 ledger-num text-[1.1rem] text-foreground">
        {value.toLocaleString()}
      </div>
    </div>
  );
}

function MicrosoftConnectForm({
  onConnected,
  readOnly,
}: {
  onConnected: () => void;
  readOnly: boolean;
}) {
  const qc = useQueryClient();
  const [tenantId, setTenantId] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [dynamicsUrl, setDynamicsUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mut = useMutation({
    mutationFn: connectMicrosoft,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integrations"] });
      qc.invalidateQueries({ queryKey: ["ms-status"] });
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
    mut.mutate({ tenantId, clientId, clientSecret, dynamicsUrl });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field
        label="Tenant ID"
        value={tenantId}
        onChange={setTenantId}
        required
        disabled={readOnly}
        placeholder="d77ff25a-f5a0-41f8-95fd-63f7d5f46b60"
      />
      <Field
        label="Client ID"
        value={clientId}
        onChange={setClientId}
        required
        disabled={readOnly}
        placeholder="9717ede3-3821-4d13-8df0-54dbb97fb8ab"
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
        label="Dynamics environment URL"
        value={dynamicsUrl}
        onChange={setDynamicsUrl}
        required
        disabled={readOnly}
        placeholder="https://yourorg.crm.dynamics.com"
      />

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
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
        Both Graph and Dynamics tokens are exchanged before saving. Required
        admin-consented Graph permissions: <span className="font-mono">User.Read.All</span>,{" "}
        <span className="font-mono">Calendars.Read</span>,{" "}
        <span className="font-mono">Mail.Read</span>. Dynamics requires the app to
        be added as an Application User with a security role.
      </div>
    </form>
  );
}
