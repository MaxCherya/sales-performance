import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App.tsx";
import { RootErrorBoundary } from "./components/RootErrorBoundary";
import { TooltipProvider } from "./components/ui/tooltip";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      staleTime: 4_000,
      retry: 1,
    },
  },
});

// Global "session expired" handler: when any /api call returns 401,
// web/src/lib/api.ts dispatches `session-expired`. We invalidate ["me"]
// which makes AuthGate flip back to the sign-in screen on the next render —
// no more cascading "API 401" toasts from every refetch loop.
if (typeof window !== "undefined") {
  window.addEventListener("session-expired", () => {
    queryClient.setQueryData(["me"], null);
    queryClient.invalidateQueries({ queryKey: ["me"] });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <TooltipProvider delayDuration={200}>
            <App />
          </TooltipProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </RootErrorBoundary>
  </React.StrictMode>,
);
