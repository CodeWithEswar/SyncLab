import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyDocumentTheme, readStoredTheme, resolveTheme } from '@synclab/ui';
import { ApplicationRoot } from './app/App';
import { loadWebConfig, type WebConfig } from './env';
import './styles.css';

// Synchronously apply theme before React renders to minimize initial flash
// without requiring an inline <script> (preserving strict CSP compatibility).
applyDocumentTheme(resolveTheme(readStoredTheme()));

function renderStartupError(rootElement: HTMLElement, message: string): void {
  const root = createRoot(rootElement);
  root.render(
    <StrictMode>
      <main
        role="alert"
        className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6 text-[var(--foreground)]"
      >
        <section className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6">
          <p className="font-mono text-xs tracking-[0.06em] text-[var(--danger-foreground)] uppercase">
            Configuration error
          </p>
          <h1 className="mt-2 text-xl font-semibold">Unable to start SyncLab</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--foreground-muted)]">{message}</p>
        </section>
      </main>
    </StrictMode>,
  );
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element "#root" was not found in index.html.');
}

let config: WebConfig;
try {
  config = loadWebConfig();
} catch (error) {
  const message =
    error instanceof Error ? error.message : 'Invalid frontend environment configuration.';
  renderStartupError(rootElement, message);
  throw error;
}

createRoot(rootElement).render(
  <StrictMode>
    <ApplicationRoot config={config} />
  </StrictMode>,
);
