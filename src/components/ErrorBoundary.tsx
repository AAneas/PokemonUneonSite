import { Component, type ErrorInfo, type ReactNode } from "react";
import { logError, openLogs, useLogsOpen } from "../logger";
import LogsScreen from "../LogsScreen";

function CrashScreen() {
  const logsOpen = useLogsOpen();
  if (logsOpen) return <LogsScreen />;
  return (
    <main className="auth-page">
      <section className="auth-card" role="alert">
        <h1>Une erreur est survenue</h1>
        <p className="subtitle">L'affichage a été interrompu. Le détail est noté dans le journal.</p>
        <form onSubmit={(event) => event.preventDefault()}>
          <button className="primary" type="button" onClick={() => location.reload()}>Recharger la page</button>
          <button className="secondary" type="button" onClick={openLogs}>Ouvrir le journal</button>
        </form>
      </section>
    </main>
  );
}

/** When a part of the site crashes while rendering: writes it in the journal, and offers a way out. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logError("Plantage de l'affichage", error, info.componentStack ?? undefined);
  }

  render(): ReactNode {
    return this.state.failed ? <CrashScreen /> : this.props.children;
  }
}
