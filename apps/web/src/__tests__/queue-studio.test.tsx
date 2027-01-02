import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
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

describe('Queues (Queue Management Studio)', () => {
  it('runs manual operations via Controls sheet Actions menu, clock submenu, recovery, Sheet inspection, and passes axe', async () => {
    const user = userEvent.setup();
    const { container } = renderQueues();

    expect(
      await screen.findByRole('heading', { name: 'Queues' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Compact mode Popover beside TabsList explains sandbox isolation
    await user.click(screen.getByRole('button', { name: 'Sandbox mode information' }));
    expect(await screen.findByText('Sandbox mode')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Open Sandbox controls Sheet
    await user.click(screen.getByRole('button', { name: 'Controls' }));
    expect(await screen.findByRole('heading', { name: 'Sandbox controls' })).toBeInTheDocument();

    const openActions = async () => {
      await user.click(screen.getByRole('button', { name: 'Manual queue actions' }));
    };

    // Add root operation & dependent update via Actions dropdown inside Sheet
    await openActions();
    await user.click(await screen.findByRole('menuitem', { name: 'Add operation' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Outbox (1)', hidden: true })).toBeInTheDocument(),
    );

    await openActions();
    await user.click(await screen.findByRole('menuitem', { name: 'Add dependent operation' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Outbox (2)', hidden: true })).toBeInTheDocument(),
    );

    // Claim batch via Actions dropdown
    await openActions();
    await user.click(await screen.findByRole('menuitem', { name: /Process next batch/i }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Leases (1)', hidden: true })).toBeInTheDocument(),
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
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Outbox (2)', hidden: true })).toBeInTheDocument(),
    );

    // Close Controls Sheet and inspect operation envelope & timeline in Sheet
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Sandbox controls' })).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole('tab', { name: 'Outbox (2)' }));
    const inspectBtns = await screen.findAllByRole('button', { name: 'Inspect' });
    const firstInspect = inspectBtns[0];
    if (!firstInspect) throw new Error('Expected Inspect button');
    await user.click(firstInspect);
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('Immutable Outbox Envelope')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('tab', { name: /Timeline/i }));
    expect(await within(sheet).findByText(/pending → claimed/i)).toBeInTheDocument();
    await user.keyboard('{Escape}');

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 35_000);

  it('steps through a guided scenario from Controls sheet and handles inbox quarantine', async () => {
    const user = userEvent.setup();
    renderQueues();

    await screen.findByRole('heading', { name: 'Queues' }, { timeout: 5000 });

    // Open Sandbox controls Sheet and execute real engine step
    await user.click(screen.getByRole('button', { name: 'Controls' }));
    await screen.findByRole('heading', { name: 'Sandbox controls' });
    await user.click(screen.getByRole('button', { name: 'Step forward' }));
    await waitFor(() => expect(screen.getByText('Step 1 of 4')).toBeInTheDocument());
    expect(screen.getByText('Paused')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Outbox (1)' })).toBeInTheDocument(),
    );

    // Verify inbox deduplication & incompatible duplicate quarantine
    await user.click(screen.getByRole('tab', { name: /Inbox/i }));
    await user.click(screen.getByRole('button', { name: 'Ingest seq #1' }));
    await waitFor(() => expect(screen.getAllByText('received').length).toBeGreaterThan(0));

    await user.click(screen.getByRole('button', { name: 'Send conflicting seq #1' }));
    await waitFor(() => expect(screen.getAllByText('quarantined').length).toBeGreaterThan(0));
    expect(screen.getAllByText('INBOX_INCOMPATIBLE_DUPLICATE').length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });
});
