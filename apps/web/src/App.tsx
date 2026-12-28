import type { WebConfig } from './env';

export interface AppProps {
  readonly config: WebConfig;
}

/**
 * Phase 01 baseline entry point.
 * Intentionally excludes the full design system, application shell, and simulated metrics.
 */
export function App({ config }: AppProps) {
  return (
    <div className="sl-shell">
      <main className="sl-panel" aria-labelledby="synclab-heading">
        <p className="sl-eyebrow">Phase 01 · Engineering Foundation</p>
        <h1 id="synclab-heading" className="sl-title">
          {config.VITE_APP_NAME}
        </h1>
        <p className="sl-tagline">Break the network. Trust the data.</p>
        <p className="sl-description">
          Offline-first synchronization engine, distributed systems simulation platform, chaos
          engineering laboratory, and developer SDK. Core synchronization modules, local storage
          adapters, and interactive studios are scheduled for subsequent phases.
        </p>

        <dl className="sl-meta">
          <div className="sl-meta-item">
            <dt className="sl-meta-label">Workspace Status</dt>
            <dd className="sl-meta-value">Foundation initialized</dd>
          </div>
          <div className="sl-meta-item">
            <dt className="sl-meta-label">Configured API Origin</dt>
            <dd className="sl-meta-value">{config.VITE_API_BASE_URL}</dd>
          </div>
          <div className="sl-meta-item">
            <dt className="sl-meta-label">Sync Engine</dt>
            <dd className="sl-meta-value">Not implemented yet</dd>
          </div>
        </dl>
      </main>
      <footer className="sl-footer">
        No simulated metrics or production database connections are active in Phase 01.
      </footer>
    </div>
  );
}
