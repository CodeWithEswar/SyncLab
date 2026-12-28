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

describe('Recovery & Reliability Studio (Phases 14–15)', () => {
  it('runs crash recovery lab, verifies journal & worker tabs, exercises backoff & circuit breaker, and passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/recovery']);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { container } = render(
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

    expect(
      await screen.findByRole(
        'heading',
        { name: 'Recovery & Reliability Studio' },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();

    // Advance Crash Laboratory to "Server committed", inject crash, restart & recover.
    const nextBtn = screen.getByRole('button', { name: 'Next execution step' });
    await user.click(nextBtn); // claimed
    await user.click(nextBtn); // submitted
    await user.click(nextBtn); // server_committed
    await user.click(screen.getByRole('button', { name: 'Inject crash' }));
    await waitFor(() => expect(screen.getByText('Worker: recovery_required')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Restart and recover' }));
    await waitFor(() => expect(screen.getByText('operational')).toBeInTheDocument());
    expect(screen.getByText('Worker: ready')).toBeInTheDocument();

    // Journal tab shows real emitted entries.
    await user.click(screen.getByRole('tab', { name: 'Execution Journal' }));
    expect(await screen.findByText('recovery_completed')).toBeInTheDocument();

    // Worker & Integrity tab displays explicit statuses without fake health score.
    await user.click(screen.getByRole('tab', { name: 'Worker & Integrity' }));
    expect(await screen.findByText('PRAGMA quick_check')).toBeInTheDocument();
    expect(screen.getByText('unsupported')).toBeInTheDocument();

    // Backoff Laboratory tab (Phase 14 preserved).
    await user.click(screen.getByRole('tab', { name: 'Backoff Laboratory' }));
    expect(screen.getByText(/Seed: #42/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resample' }));
    await waitFor(() => expect(screen.getByText(/Seed: #43/i)).toBeInTheDocument());

    // Circuit Breakers tab (Phase 14 preserved).
    await user.click(screen.getByRole('tab', { name: 'Circuit Breakers' }));
    const failBtn = screen.getByRole('button', { name: 'Inject failure' });
    for (let i = 0; i < 5; i += 1) {
      await user.click(failBtn);
    }
    await waitFor(() => expect(screen.getByText('Circuit: open')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Simulate cooldown expiry' }));
    await user.click(screen.getByRole('button', { name: 'Record success' }));
    await user.click(screen.getByRole('button', { name: 'Record success' }));
    await waitFor(() => expect(screen.getByText('Circuit: closed')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
