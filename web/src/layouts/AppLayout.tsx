import { useState, type ReactNode } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  Link2,
  LogOut,
  Menu,
  Plug,
  Settings as SettingsIcon,
  TrendingUp,
  Tv,
  Users,
  Video,
  X,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

// Shell v3 — "private-banking letterhead".
//   Row 1: navy header, small brand mark on the left, primary sections in
//          the middle, admin + user on the right. A gold hairline rule
//          runs directly under the header, edge to edge — the signature.
//   The main content sits on the same navy paper with generous margins,
//   pushed away from the edges so it reads like a bound report page.

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  ownerAdminOnly?: boolean;
  section: "primary" | "admin";
}

const NAV: NavItem[] = [
  { to: "/", label: "Overview", icon: <LayoutGrid className="h-3.5 w-3.5" />, section: "primary" },
  { to: "/meetings", label: "Meetings", icon: <Video className="h-3.5 w-3.5" />, section: "primary" },
  { to: "/activity", label: "Activity", icon: <TrendingUp className="h-3.5 w-3.5" />, section: "primary" },
  { to: "/groups", label: "Groups", icon: <Users className="h-3.5 w-3.5" />, ownerAdminOnly: true, section: "admin" },
  { to: "/team", label: "Members", icon: <Users className="h-3.5 w-3.5" />, section: "admin" },
  { to: "/rep-mapping", label: "Reps", icon: <Link2 className="h-3.5 w-3.5" />, ownerAdminOnly: true, section: "admin" },
  { to: "/integrations", label: "Integrations", icon: <Plug className="h-3.5 w-3.5" />, ownerAdminOnly: true, section: "admin" },
  { to: "/tv", label: "TV", icon: <Tv className="h-3.5 w-3.5" />, section: "admin" },
  { to: "/settings", label: "Settings", icon: <SettingsIcon className="h-3.5 w-3.5" />, section: "admin" },
];

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: me } = useMe();
  const qc = useQueryClient();

  async function handleSignOut() {
    await authClient.signOut();
    qc.invalidateQueries({ queryKey: ["me"] });
  }

  const role = me?.role ?? null;
  const visibleNav = NAV.filter((item) => {
    if (item.ownerAdminOnly && role !== "owner" && role !== "admin") return false;
    return true;
  });
  const primary = visibleNav.filter((n) => n.section === "primary");
  const admin = visibleNav.filter((n) => n.section === "admin");

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar
        primary={primary}
        admin={admin}
        userEmail={me?.email}
        onSignOut={handleSignOut}
        onOpenMobile={() => setMobileOpen(true)}
      />
      {mobileOpen && (
        <MobileNav
          items={visibleNav}
          userEmail={me?.email}
          onClose={() => setMobileOpen(false)}
          onSignOut={handleSignOut}
        />
      )}
      <main className="flex-1">
        <div className="mx-auto w-full max-w-[1500px] px-6 py-10 lg:px-12">
          <Outlet />
        </div>
      </main>
      <footer className="mx-auto w-full max-w-[1500px] px-6 pb-8 pt-4 lg:px-12">
        <div className="hairline mb-4 w-full" />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[0.68rem] uppercase tracking-[0.18em] text-muted-foreground/70">
          <span>Sales Performance · Ledger view</span>
          <span>Encrypted in transit · Session-signed</span>
        </div>
      </footer>
    </div>
  );
}

function TopBar({
  primary,
  admin,
  userEmail,
  onSignOut,
  onOpenMobile,
}: {
  primary: NavItem[];
  admin: NavItem[];
  userEmail?: string;
  onSignOut: () => void;
  onOpenMobile: () => void;
}) {
  const [adminOpen, setAdminOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-navy-900/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-8 px-6 lg:px-12">
        <Brand />
        {/* Primary sections — inline, always visible on desktop. */}
        <nav className="hidden items-center gap-1 md:flex">
          {primary.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                cn(
                  "relative flex items-center gap-1.5 rounded-sm px-3 py-4 text-[0.78rem] font-medium tracking-wide transition-colors",
                  isActive
                    ? "text-foreground after:absolute after:inset-x-2 after:-bottom-px after:h-px after:bg-gold-500/80"
                    : "text-muted-foreground hover:text-foreground",
                )
              }
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {/* Admin menu — collapsed by default so the top bar stays compact. */}
          {admin.length > 0 && (
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setAdminOpen((v) => !v)}
                className={cn(
                  "flex items-center gap-1.5 rounded-sm border border-border/50 px-3 py-1.5 text-[0.75rem] font-medium tracking-wide text-foreground/80 transition-colors hover:border-gold-500/40 hover:text-foreground",
                  adminOpen && "border-gold-500/50 text-foreground",
                )}
              >
                Administration
                <span className="text-muted-foreground">↓</span>
              </button>
              {adminOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setAdminOpen(false)} aria-hidden />
                  <div className="surface-elevated absolute right-0 z-40 mt-2 w-56 rounded-md border border-border/70 p-1.5">
                    <div className="eyebrow px-2 pb-1 pt-1">Workspace</div>
                    {admin.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setAdminOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            "flex items-center gap-2 rounded-sm px-2 py-1.5 text-[0.8rem]",
                            isActive
                              ? "bg-navy-700/80 text-foreground"
                              : "text-foreground/85 hover:bg-navy-800/70",
                          )
                        }
                      >
                        <span className="text-gold-400/80">{item.icon}</span>
                        {item.label}
                      </NavLink>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* User block — email + sign out. Subtly separated from admin. */}
          <div className="hidden items-center gap-3 border-l border-border/60 pl-3 md:flex">
            {userEmail && (
              <div className="flex flex-col items-end leading-tight">
                <span className="text-[0.7rem] uppercase tracking-[0.18em] text-muted-foreground">
                  Signed in
                </span>
                <span className="max-w-[180px] truncate text-[0.78rem] text-foreground/90">
                  {userEmail}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="rounded-sm border border-transparent p-1.5 text-muted-foreground transition-colors hover:border-rose-500/30 hover:bg-rose-950/40 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenMobile}
            className="rounded-sm border border-border/60 p-1.5 text-foreground hover:border-gold-500/40 md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </div>
      {/* Signature gold rule — the mark of a private-bank letterhead. */}
      <div className="gold-rule w-full" />
    </header>
  );
}

function MobileNav({
  items,
  userEmail,
  onClose,
  onSignOut,
}: {
  items: NavItem[];
  userEmail?: string;
  onClose: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 md:hidden">
      <div className="absolute inset-0 bg-navy-950/80 backdrop-blur-sm" onClick={onClose} />
      <div className="surface-elevated absolute right-0 top-0 flex h-full w-72 flex-col border-l border-border/70">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <Brand />
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-transparent p-1.5 text-muted-foreground hover:border-gold-500/40 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="gold-rule w-full" />
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-sm px-3 py-2 text-sm font-medium",
                  isActive
                    ? "bg-navy-700/80 text-foreground"
                    : "text-foreground/80 hover:bg-navy-800/70",
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={
                      isActive ? "text-gold-400" : "text-muted-foreground"
                    }
                  >
                    {item.icon}
                  </span>
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-border/60 p-3">
          {userEmail && (
            <div className="truncate px-3 pb-2 text-[0.7rem] uppercase tracking-[0.16em] text-muted-foreground">
              {userEmail}
            </div>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="flex w-full items-center gap-2 rounded-sm border border-transparent px-3 py-2 text-sm text-rose-200 hover:border-rose-500/30 hover:bg-rose-950/40"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

// Brand mark — a small navy "seal" with a gold border and the two initials
// engraved in gold. Reads as a monogrammed letterhead, not a startup logo.
function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-8 w-8 items-center justify-center rounded-sm border border-gold-500/40 bg-navy-950/80 shadow-[inset_0_1px_0_0_oklch(0.94_0.03_82/0.15)]">
        <span className="text-[0.62rem] font-semibold tracking-[0.18em] text-gold-300">
          SP
        </span>
      </div>
      <div className="leading-tight">
        <div className="text-[0.62rem] uppercase tracking-[0.24em] text-gold-400/80">
          Vita
        </div>
        <div className="text-[0.9rem] font-semibold tracking-tight text-foreground">
          Sales Performance
        </div>
      </div>
    </div>
  );
}
