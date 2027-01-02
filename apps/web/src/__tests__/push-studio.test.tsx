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

if (typeof Element !== 'undefined') {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = () => undefined;
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = () => undefined;
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => undefined;
  }
}

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

function renderPushStudio() {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  const router = createTestRouter(TEST_CONFIG, ['/sync']);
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

describe('Push Synchronization Studio (Phase 11)', () => {
  it('queues an operation via Actions menu, runs Sync now, inspects receipts, and passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = renderPushStudio();

    expect(
      await screen.findByRole('heading', { name: 'Synchronization' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Simulation')).toBeInTheDocument();
    expect(screen.queryByText(/live PostgreSQL sync requires DATABASE_URL/i)).toBeNull();

    // Queue via consolidated Actions menu
    await user.click(screen.getByRole('button', { name: 'More sync actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Queue local record' }));
    await waitFor(() => expect(screen.getByText('1 pending op')).toBeInTheDocument());

    // Primary Sync now runs push + pull consistently
    await user.click(screen.getByRole('button', { name: 'Sync now' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Receipts (1)' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('tab', { name: 'Operations (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Requests (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Change Log (1)' })).toBeInTheDocument();
    expect(screen.getAllByText('Checkpoint #1').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Checking server receipts')).toBeInTheDocument();
    expect(screen.getAllByText('Completed').length).toBeGreaterThanOrEqual(1);

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 30_000);

  it('keeps counters consistent on lost response after commit and deduplicates on replay', async () => {
    const user = userEvent.setup();
    renderPushStudio();

    expect(
      await screen.findByRole('heading', { name: 'Synchronization' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Switch network behavior to Lose response after commit
    await user.click(screen.getByRole('button', { name: 'Configure' }));
    await user.click(screen.getByRole('combobox', { name: 'Laboratory network behavior' }));
    await user.click(await screen.findByRole('option', { name: 'Lose response after commit' }));
    await user.click(screen.getByRole('button', { name: 'Close configuration' }));

    // Queue local record via Actions menu
    await user.click(screen.getByRole('button', { name: 'More sync actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Queue local record' }));
    await waitFor(() => expect(screen.getByText('1 pending op')).toBeInTheDocument());

    // Push under lost-response fault
    await user.click(screen.getByRole('button', { name: 'Sync now' }));
    await waitFor(() =>
      expect(screen.getByText('Confirmation pending — response interrupted')).toBeInTheDocument(),
    );
    // Every single counter matches the real engine & single authoritative server ledger!
    expect(screen.getByRole('tab', { name: 'Operations (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Requests (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Receipts (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Change Log (1)' })).toBeInTheDocument();
    expect(screen.getByText('Unknown outcomes').nextElementSibling).toHaveTextContent(/^1$/);

    // Restore network and click Recover outcome (primary button switches automatically!)
    await user.click(screen.getByRole('button', { name: 'Configure' }));
    await user.click(screen.getByRole('combobox', { name: 'Laboratory network behavior' }));
    await user.click(await screen.findByRole('option', { name: 'Normal delivery' }));
    await user.click(screen.getByRole('button', { name: 'Close configuration' }));
    await user.click(screen.getByRole('button', { name: 'Recover outcome' }));

    await waitFor(() =>
      expect(screen.getByText('Unknown outcomes').nextElementSibling).toHaveTextContent(/^0$/),
    );
    expect(screen.getByRole('tab', { name: 'Receipts (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Change Log (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Requests (2)' })).toBeInTheDocument();
    expect(screen.queryByText('Confirmation pending — response interrupted')).toBeNull();
    vi.unstubAllGlobals();
  }, 30_000);
});
