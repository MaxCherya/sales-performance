import { useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Plug,
  Tv,
  Users,
  Settings as SettingsIcon,
  Link2,
  LogOut,
  Phone,
  Menu,
  X,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  ownerAdminOnly?: boolean;
}

const NAV: NavItem[] = [
  { to: "/", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: "/team", label: "Team", icon: <Users className="h-4 w-4" /> },
  { to: "/integrations", label: "Integrations", icon: <Plug className="h-4 w-4" />, ownerAdminOnly: true },
  { to: "/rep-mapping", label: "Rep Mapping", icon: <Link2 className="h-4 w-4" />, ownerAdminOnly: true },
  { to: "/tv", label: "TV Mode", icon: <Tv className="h-4 w-4" /> },
  { to: "/settings", label: "Settings", icon: <SettingsIcon className="h-4 w-4" /> },
];

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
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

  return (
    <div className="flex min-h-screen bg-background">
      <DesktopSidebar
        nav={visibleNav}
        onSignOut={handleSignOut}
        userEmail={me?.email}
      />

      <AnimatePresence>
        {mobileOpen && (
          <MobileSidebar
            nav={visibleNav}
            onClose={() => setMobileOpen(false)}
            onSignOut={handleSignOut}
            userEmail={me?.email}
            currentPath={location.pathname}
          />
        )}
      </AnimatePresence>

      <div className="flex flex-1 flex-col">
        <MobileTopBar onOpen={() => setMobileOpen(true)} />
        <main className="flex-1">
          <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

function DesktopSidebar({
  nav,
  onSignOut,
  userEmail,
}: {
  nav: NavItem[];
  onSignOut: () => void;
  userEmail?: string;
}) {
  return (
    <aside className="hidden w-60 flex-shrink-0 flex-col border-r border-white/5 bg-card/40 backdrop-blur-sm lg:flex">
      <Brand />
      <Nav nav={nav} />
      <UserCard email={userEmail} onSignOut={onSignOut} />
    </aside>
  );
}

function MobileSidebar({
  nav,
  onClose,
  onSignOut,
  userEmail,
  currentPath,
}: {
  nav: NavItem[];
  onClose: () => void;
  onSignOut: () => void;
  userEmail?: string;
  currentPath: string;
}) {
  return (
    <>
      <motion.div
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.aside
        className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/10 bg-card/95 backdrop-blur-xl lg:hidden"
        initial={{ x: -260 }}
        animate={{ x: 0 }}
        exit={{ x: -260 }}
        transition={{ type: "tween", duration: 0.18 }}
        key={currentPath}
      >
        <div className="flex items-center justify-between px-4 pt-4">
          <Brand inline />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <Nav nav={nav} onNavigate={onClose} />
        <UserCard email={userEmail} onSignOut={onSignOut} />
      </motion.aside>
    </>
  );
}

function MobileTopBar({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="flex items-center justify-between border-b border-white/5 bg-card/40 px-4 py-3 lg:hidden">
      <Brand inline />
      <button
        type="button"
        onClick={onOpen}
        className="rounded-md border border-white/10 bg-white/5 p-1.5 text-foreground hover:bg-white/10"
      >
        <Menu className="h-4 w-4" />
      </button>
    </div>
  );
}

function Brand({ inline }: { inline?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2.5",
        inline ? "" : "px-5 pt-5 pb-4",
      )}
    >
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
        <Phone className="h-4 w-4" />
      </div>
      <div className="leading-tight">
        <div className="text-sm font-semibold tracking-tight text-foreground">
          Sales Performance
        </div>
        <div className="text-[11px] text-muted-foreground">RingCentral · live</div>
      </div>
    </div>
  );
}

function Nav({
  nav,
  onNavigate,
}: {
  nav: NavItem[];
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex-1 space-y-0.5 px-3 py-2">
      {nav.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-emerald-500/15 text-emerald-200"
                : "text-foreground/75 hover:bg-white/5 hover:text-foreground",
            )
          }
        >
          {item.icon}
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

function UserCard({
  email,
  onSignOut,
}: {
  email?: string;
  onSignOut: () => void;
}) {
  return (
    <div className="border-t border-white/5 p-3">
      <div className="flex items-center gap-2 rounded-lg bg-white/[0.02] px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-foreground">
            {email ?? "—"}
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          title="Sign out"
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-200"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
