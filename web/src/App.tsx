import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./layouts/AppLayout";
import { AuthScreen } from "./components/AuthScreen";
import { AcceptInvitationPage } from "./pages/AcceptInvitationPage";
import { DashboardPage } from "./pages/DashboardPage";
import { IntegrationsPage } from "./pages/IntegrationsPage";
import { RepMappingPage } from "./pages/RepMappingPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TeamPage } from "./pages/TeamPage";
import { TvSettingsPage } from "./pages/TvSettingsPage";
import { TvDisplayPage } from "./pages/TvDisplayPage";
import { Skeleton } from "./components/ui/skeleton";
import { useMe } from "./hooks/use-me";

export default function App() {
  return (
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
        <div className="max-w-md rounded-xl border border-amber-400/20 bg-amber-500/[0.04] p-6 text-center">
          <div className="text-base font-semibold text-amber-200">
            No organization yet
          </div>
          <div className="mt-2 text-sm text-amber-200/70">
            Your account isn't linked to a workspace. Ask an admin for an
            invitation, or contact support.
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
        <Route path="integrations" element={<IntegrationsPage />} />
        <Route path="rep-mapping" element={<RepMappingPage />} />
        <Route path="tv" element={<TvSettingsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
