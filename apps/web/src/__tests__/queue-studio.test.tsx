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

describe('Queue Lifecycle Simulator & Inspector', () => {
  it('runs manual operations via Actions menu, clock submenu, recovery, inspection, and passes axe', async () => {
    const user = userEvent.setup();
    const { container } = renderQueues();

    expect(
      await screen.findByRole('heading', { name: 'Queue Management Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Compact Popover info trigger replaces oversized banner
    await user.click(screen.getByRole('button', { name: 'Simulation isolation info' }));
    expect(await screen.findByText('Simulation mode')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    const openActions = async () => {
      await user.click(screen.getByRole('button', { name: 'Manual queue actions' }));
    };

    // Add root operation & dependent update via Actions dropdown
    await openActions();
    await user.click(await screen.findByRole('menuitem', { name: 'Add operation' }));
    await waitFor(() => expect(screen.getByText('Outbox: 1')).toBeInTheDocument());

    await openActions();
    await user.click(await screen.findByRole('menuitem', { name: 'Add dependent operation' }));
    await waitFor(() => expect(screen.getByText('Outbox: 2')).toBeInTheDocument());

    // Claim batch via Actions dropdown
    await openActions();
    await user.click(await screen.findByRole('menuitem', { name: /Process next batch/i }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Leases (1)' })).toBeInTheDocument(),
    );

    // Advance clock via submenu (+15 seconds) using keyboard navigation, then recover expired claims
    await openActions();
    expect(
      await screen.findByRole('menuitem', { name: /Recover expired claims \(0\)/i }),
    ).toHaveAttribute('data-disabled');
    const advanceTrigger = screen.getByRole('menuitem', { name: 'Advance clock' });
    advanceTrigger.focus();
    await user.keyboard('{ArrowRight}');
    const plus15 = await screen.findByRole('menuitem', { name: '+15 seconds' });
    plus15.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getAllByText('12:00:15 UTC').length).toBeGreaterThan(0));
    await waitFor(() =>
      expect(screen.queryByRole('menuitem', { name: 'Advance clock' })).not.toBeInTheDocument(),
    );

    await openActions();
    const recoverItem = await screen.findByRole('menuitem', {
      name: /Recover expired claims \(1\)/i,
    });
    await user.click(recoverItem);
    await waitFor(() => expect(screen.getByText('Outbox: 2')).toBeInTheDocument());

    // Inspect operation envelope & timeline
    await user.click(screen.getByRole('tab', { name: 'Outbox (2)' }));
    const inspectBtns = await screen.findAllByRole('button', { name: 'Inspect' });
    const firstInspect = inspectBtns[0];
    if (!firstInspect) throw new Error('Expected Inspect button');
    await user.click(firstInspect);
    await waitFor(() => expect(screen.getByText('Immutable Outbox Envelope')).toBeInTheDocument());
    await user.click(screen.getByRole('tab', { name: /Timeline/i }));
    expect(await screen.findByText(/pending → claimed/i)).toBeInTheDocument();
    await user.keyboard('{Escape}');

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 35_000);

  it('steps through a guided scenario and handles inbox quarantine', async () => {
    const user = userEvent.setup();
    renderQueues();

    await screen.findByRole('heading', { name: 'Queue Management Studio' }, { timeout: 5000 });

    // Execute real engine step via guided scenario Step icon button
    await user.click(screen.getByRole('button', { name: 'Step forward' }));
    await waitFor(() => expect(screen.getByText('Outbox: 1')).toBeInTheDocument());
    expect(screen.getByText('Step 1 of 4')).toBeInTheDocument();
    expect(screen.getByText('Paused')).toBeInTheDocument();

    // Verify inbox deduplication & incompatible duplicate quarantine
    await user.click(screen.getByRole('tab', { name: /Inbox/i }));
    await user.click(screen.getByRole('button', { name: 'Ingest seq #1' }));
    await waitFor(() => expect(screen.getByText('received')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Send conflicting seq #1' }));
    await waitFor(() => expect(screen.getByText('quarantined')).toBeInTheDocument());
    expect(screen.getByText('INBOX_INCOMPATIBLE_DUPLICATE')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
