import { useState, type FormEvent } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Crown,
  Loader2,
  Mail,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  changeMemberRole,
  inviteMember,
  listTeam,
  removeMember,
  revokeInvitation,
  type TeamInvitation,
  type TeamMember,
} from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";
import { PageHeader } from "./IntegrationsPage";

export function TeamPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "owner" || me?.role === "admin";
  const isOwner = me?.role === "owner";

  const { data, isLoading } = useQuery({
    queryKey: ["team"],
    queryFn: listTeam,
  });

  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Team"
        subtitle="Manage who has access to this workspace."
        actions={
          isAdmin ? (
            <Button onClick={() => setInviteOpen(true)} size="sm">
              <UserPlus className="mr-1.5 h-3.5 w-3.5" />
              Invite teammate
            </Button>
          ) : null
        }
      />

      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <Users className="h-4 w-4 text-emerald-300" />
          <CardTitle>Members</CardTitle>
          {data && (
            <span className="ml-auto text-xs text-muted-foreground">
              {data.members.length} {data.members.length === 1 ? "member" : "members"}
            </span>
          )}
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-xs text-muted-foreground">Loading…</div>
          ) : data?.members.length ? (
            <div className="divide-y divide-white/5">
              {data.members.map((m) => (
                <MemberRow
                  key={m.id}
                  member={m}
                  isMe={m.userId === me?.userId}
                  canEdit={isAdmin}
                  canManageOwners={isOwner}
                />
              ))}
            </div>
          ) : (
            <div className="text-xs text-muted-foreground">No members yet.</div>
          )}
        </CardContent>
      </Card>

      {data && data.invitations.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center gap-2">
            <Mail className="h-4 w-4 text-amber-300" />
            <CardTitle>Pending invitations</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-white/5">
              {data.invitations.map((inv) => (
                <InvitationRow key={inv.id} invitation={inv} canEdit={isAdmin} />
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <AnimatePresence>
        {inviteOpen && <InviteModal onClose={() => setInviteOpen(false)} />}
      </AnimatePresence>
    </div>
  );
}

function RoleBadge({ role }: { role: string }) {
  if (role === "owner") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-200">
        <Crown className="h-3 w-3" />
        owner
      </span>
    );
  }
  if (role === "admin") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-violet-200">
        <Shield className="h-3 w-3" />
        admin
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
      member
    </span>
  );
}

function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const palette = [
    "bg-emerald-500/20 text-emerald-300",
    "bg-violet-500/20 text-violet-300",
    "bg-amber-500/20 text-amber-300",
    "bg-sky-500/20 text-sky-300",
    "bg-rose-500/20 text-rose-300",
    "bg-teal-500/20 text-teal-300",
  ];
  return palette[h % palette.length]!;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return "??";
  if (parts.length === 1) return (parts[0].slice(0, 2) || "??").toUpperCase();
  return ((parts[0][0] ?? "") + (parts[parts.length - 1]?.[0] ?? "")).toUpperCase();
}

function MemberRow({
  member,
  isMe,
  canEdit,
  canManageOwners,
}: {
  member: TeamMember;
  isMe: boolean;
  canEdit: boolean;
  canManageOwners: boolean;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const roleMut = useMutation({
    mutationFn: (role: "owner" | "admin" | "member") =>
      changeMemberRole(member.id, role),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team"] }),
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Failed to change role"),
  });

  const removeMut = useMutation({
    mutationFn: () => removeMember(member.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team"] }),
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Failed to remove member"),
  });

  // Only owners can promote/demote owner role.
  const allowedRoles: Array<"owner" | "admin" | "member"> = canManageOwners
    ? ["owner", "admin", "member"]
    : ["admin", "member"];

  return (
    <div className="flex flex-wrap items-center gap-3 py-3">
      <div
        className={cn(
          "flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold ring-1 ring-white/10",
          avatarColor(member.userId),
        )}
      >
        {initials(member.user.name || member.user.email)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <span className="truncate">{member.user.name || member.user.email}</span>
          {isMe && (
            <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              you
            </span>
          )}
        </div>
        <div className="text-xs text-muted-foreground">{member.user.email}</div>
      </div>
      {canEdit && !isMe ? (
        <select
          value={member.role}
          onChange={(e) =>
            roleMut.mutate(e.target.value as "owner" | "admin" | "member")
          }
          disabled={roleMut.isPending}
          className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-foreground outline-none focus:border-emerald-400/40"
        >
          {allowedRoles.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      ) : (
        <RoleBadge role={member.role} />
      )}
      {canEdit && !isMe && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            if (confirm(`Remove ${member.user.name || member.user.email}?`)) {
              removeMut.mutate();
            }
          }}
          disabled={removeMut.isPending}
          title="Remove member"
        >
          {removeMut.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5 text-rose-300" />
          )}
        </Button>
      )}
      {error && (
        <div className="basis-full text-xs text-rose-200">{error}</div>
      )}
    </div>
  );
}

function InvitationRow({
  invitation,
  canEdit,
}: {
  invitation: TeamInvitation;
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const revokeMut = useMutation({
    mutationFn: () => revokeInvitation(invitation.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team"] }),
  });
  const expiresIn = Math.max(
    0,
    Math.round(
      (new Date(invitation.expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000),
    ),
  );
  const inviteLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/accept-invitation/${invitation.id}`
      : "";
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be blocked on non-HTTPS LAN — fall back to selection.
      window.prompt("Copy the invite link:", inviteLink);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3 py-3">
      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30">
        <Mail className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground">
          {invitation.email}
        </div>
        <div className="text-xs text-muted-foreground">
          Invited as {invitation.role} · expires in {expiresIn}d
        </div>
      </div>
      {canEdit && (
        <>
          <Button variant="outline" size="sm" onClick={copyLink}>
            {copied ? "Copied" : "Copy link"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => revokeMut.mutate()}
            disabled={revokeMut.isPending}
          >
            {revokeMut.isPending && (
              <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            )}
            Revoke
          </Button>
        </>
      )}
    </div>
  );
}

function InviteModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [error, setError] = useState<string | null>(null);
  const [createdInviteId, setCreatedInviteId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const mut = useMutation({
    mutationFn: () => inviteMember({ email, role }),
    onSuccess: (inv) => {
      qc.invalidateQueries({ queryKey: ["team"] });
      setCreatedInviteId(inv.id);
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Invite failed"),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mut.mutate();
  }

  const inviteLink = createdInviteId
    ? `${window.location.origin}/accept-invitation/${createdInviteId}`
    : "";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("Copy the invite link:", inviteLink);
    }
  }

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
        <form
          onSubmit={onSubmit}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-2xl border border-white/10 bg-card/95 p-5 shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-4 flex items-center justify-between">
            <div className="text-sm font-semibold text-foreground">
              {createdInviteId ? "Invitation ready" : "Invite teammate"}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground hover:bg-white/5 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {createdInviteId ? (
            <>
              <p className="text-sm text-muted-foreground">
                Share this link with <span className="text-foreground">{email}</span>.
                They'll be able to sign up with this email and join your workspace
                as <span className="text-foreground">{role}</span>.
              </p>
              <div className="mt-3 flex items-center gap-2 rounded-md border border-white/10 bg-white/5 px-3 py-2">
                <input
                  readOnly
                  value={inviteLink}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 truncate bg-transparent text-xs text-foreground outline-none"
                />
                <Button type="button" size="sm" onClick={copyLink}>
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <div className="mt-4 flex justify-end">
                <Button type="button" onClick={onClose}>
                  Done
                </Button>
              </div>
            </>
          ) : (
            <>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  Email
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="off"
                  placeholder="teammate@company.com"
                  className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-emerald-400/40"
                />
              </label>

              <label className="mt-3 block">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">
                  Role
                </span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as "admin" | "member")}
                  className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-foreground outline-none focus:border-emerald-400/40"
                >
                  <option value="member">Member — can view dashboard</option>
                  <option value="admin">Admin — can manage integrations + team</option>
                </select>
              </label>

              {error && (
                <div className="mt-3 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {error === "already_member"
                    ? "This person is already a member of the workspace."
                    : error}
                </div>
              )}

              <div className="mt-4 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={mut.isPending}>
                  {mut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Generate invite link
                </Button>
              </div>

              <div className="mt-3 text-[11px] text-muted-foreground">
                Email delivery isn't wired yet — you'll get a shareable link
                here once created.
              </div>
            </>
          )}
        </form>
      </motion.div>
    </>
  );
}
