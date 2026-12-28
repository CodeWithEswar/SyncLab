import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { loadWebConfig, type WebConfig } from './env';
import './styles.css';

function renderStartupError(rootElement: HTMLElement, message: string): void {
  const root = createRoot(rootElement);
  root.render(
    <StrictMode>
      <main className="sl-shell" role="alert">
        <section className="sl-panel">
          <p className="sl-eyebrow">Configuration error</p>
          <h1 className="sl-title">Unable to start SyncLab</h1>
          <p className="sl-description">{message}</p>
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
    <ErrorBoundary>
      <App config={config} />
    </ErrorBoundary>
  </StrictMode>,
);
