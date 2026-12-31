import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RootErrorBoundary } from './components/ErrorBoundary';
import { loadWebConfig } from './env';
import './styles.css';

// Keep the emergency path outside the shared UI module graph.
async function start(root: HTMLElement) {
  const config = loadWebConfig();
  const { ApplicationRoot } = await import('./app/App');
  createRoot(root).render(
    <StrictMode>
      <RootErrorBoundary>
        <ApplicationRoot config={config} />
      </RootErrorBoundary>
    </StrictMode>,
  );
}
const root = document.getElementById('root');
if (root)
  void start(root).catch(() => {
    const emergency = document.getElementById('startup-recovery');
    if (emergency) root.replaceChildren(emergency);
  });
