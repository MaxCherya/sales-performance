import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./layouts/AppLayout";
import { AuthScreen } from "./components/AuthScreen";
import { DashboardPage } from "./pages/DashboardPage";
import { Skeleton } from "./components/ui/skeleton";
import { useMe } from "./hooks/use-me";

// DashboardPage stays eager — it's the landing page and we don't want a
// loading skeleton on first paint after sign-in. Everything else is split
// into its own chunk to keep the initial bundle small. Public TV viewers
// only download the TvDisplayPage chunk + dependencies, not the admin surface.
const AcceptInvitationPage = lazy(() =>
  import("./pages/AcceptInvitationPage").then((m) => ({ default: m.AcceptInvitationPage })),
);
const IntegrationsPage = lazy(() =>
  import("./pages/IntegrationsPage").then((m) => ({ default: m.IntegrationsPage })),
);
const RepMappingPage = lazy(() =>
  import("./pages/RepMappingPage").then((m) => ({ default: m.RepMappingPage })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const TeamPage = lazy(() =>
  import("./pages/TeamPage").then((m) => ({ default: m.TeamPage })),
);
const MeetingsPage = lazy(() =>
  import("./pages/MeetingsPage").then((m) => ({ default: m.MeetingsPage })),
);
const GroupsPage = lazy(() =>
  import("./pages/GroupsPage").then((m) => ({ default: m.GroupsPage })),
);
const ActivityPage = lazy(() =>
  import("./pages/ActivityPage").then((m) => ({ default: m.ActivityPage })),
);
const TvSettingsPage = lazy(() =>
  import("./pages/TvSettingsPage").then((m) => ({ default: m.TvSettingsPage })),
);
const TvDisplayPage = lazy(() =>
  import("./pages/TvDisplayPage").then((m) => ({ default: m.TvDisplayPage })),
);

function PageFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Skeleton className="h-32 w-72 rounded-xl" />
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Public TV display — no auth, scoped by token. */}
        <Route path="/tv/:token" element={<TvDisplayPage />} />

        {/* Invitation acceptance — must be reachable while signed out. */}
        <Route
          path="/accept-invitation/:invitationId"
          element={<AcceptInvitationPage />}
        />

        {/* Everything else goes through the auth + tenant gate. */}
        <Route path="/*" element={<AuthGate />} />
      </Routes>
    </Suspense>
  );
}

function AuthGate() {
  const meQuery = useMe();

  if (meQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Skeleton className="h-32 w-72 rounded-xl" />
      </div>
    );
  }

  if (!meQuery.data) {
    return <AuthScreen />;
  }

  if (!meQuery.data.orgId) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="surface-elevated max-w-md rounded-lg border border-gold-500/30 p-8 text-center">
          <div className="gold-rule mb-5 w-full" />
          <div className="eyebrow">Access required</div>
          <div className="mt-3 font-display text-xl font-normal tracking-tight text-foreground">
            No workspace assigned
          </div>
          <div className="mt-2 text-sm text-muted-foreground">
            Your account isn't linked to a workspace yet. Ask an administrator
            for an invitation, or contact support.
          </div>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="meetings" element={<MeetingsPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="groups" element={<GroupsPage />} />
        <Route path="integrations" element={<IntegrationsPage />} />
        <Route path="rep-mapping" element={<RepMappingPage />} />
        <Route path="tv" element={<TvSettingsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
