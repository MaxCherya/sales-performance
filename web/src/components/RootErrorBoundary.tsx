import { Component, type ReactNode } from "react";

interface State {
  error: Error | null;
}

/**
 * Catches render-time exceptions anywhere in the tree and shows a recovery UI
 * instead of leaving the user staring at a blank page. Errors from data
 * fetching (TanStack Query) are caught by query-level error states, not here.
 */
export class RootErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }): void {
    // Surface to the browser console for now; once Sentry is wired this is
    // where Sentry.captureException(error, { extra: info }) goes.
    console.error("RootErrorBoundary caught:", error, info);
  }

  private handleReset = (): void => {
    this.setState({ error: null });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-xl border border-rose-400/20 bg-rose-500/[0.04] p-6 text-center">
          <div className="text-base font-semibold text-rose-200">
            Something went wrong
          </div>
          <div className="mt-2 break-words text-sm text-rose-200/70">
            {this.state.error.message || "An unexpected error occurred."}
          </div>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-foreground hover:bg-white/[0.08]"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded-md bg-rose-500/20 px-3 py-1.5 text-xs text-rose-100 hover:bg-rose-500/30"
            >
              Reload page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
