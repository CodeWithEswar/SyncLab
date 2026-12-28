import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

function renderQueues() {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  const router = createTestRouter(TEST_CONFIG, ['/queues']);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <QueryClientProvider client={queryClient}>
              <AuthProvider config={TEST_CONFIG} clientOverride={null}>
                <RouterProvider router={router} />
              </AuthProvider>
            </QueryClientProvider>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>,
  );
}

describe('Queue Management Studio (Phase 10)', () => {
  it('enqueues operations, claims a fenced batch, recovers stale claims, and passes axe', async () => {
    const user = userEvent.setup();
    const { container } = renderQueues();

    expect(
      await screen.findByRole('heading', { name: 'Queue Management Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Isolated browser sandbox/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Enqueue create' }));
    await waitFor(() => expect(screen.getByText('Outbox: 1')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Enqueue chained update' }));
    await waitFor(() => expect(screen.getByText('Outbox: 2')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Claim batch' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Leases (1)' })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: /Expire clock/i }));
    await waitFor(() => expect(screen.getByText('Outbox: 2')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 15_000);

  it('handles inbox deduplication and incompatible duplicate quarantine', async () => {
    const user = userEvent.setup();
    renderQueues();

    await screen.findByRole('heading', { name: 'Queue Management Studio' }, { timeout: 5000 });
    await user.click(screen.getByRole('tab', { name: /Inbox/i }));

    await user.click(screen.getByRole('button', { name: 'Ingest seq #1' }));
    await waitFor(() => expect(screen.getByText('received')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Send conflicting seq #1' }));
    await waitFor(() => expect(screen.getByText('quarantined')).toBeInTheDocument());
    expect(screen.getByText('INBOX_INCOMPATIBLE_DUPLICATE')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
