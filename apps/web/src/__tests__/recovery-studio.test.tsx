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

describe('Recovery & Reliability Studio', () => {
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
      await screen.findByRole('heading', { name: 'Recovery & Reliability' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Check compact Lab boundary info Popover (replaces permanent blue banner)
    await user.click(screen.getByRole('button', { name: 'Recovery runtime boundary information' }));
    expect(await screen.findByText('RET-027 · REC-029')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Advance Crash Laboratory to "Server committed", inject crash, restart & recover.
    const nextBtn = screen.getByRole('button', { name: 'Next execution step' });
    await user.click(nextBtn); // claimed
    await user.click(nextBtn); // submitted
    await user.click(nextBtn); // server_committed
    await user.click(screen.getByRole('button', { name: 'Inject crash' }));
    await waitFor(() =>
      expect(screen.getAllByText('Worker: recovery_required').length).toBeGreaterThanOrEqual(1),
    );

    await user.click(screen.getByRole('button', { name: 'Restart and recover' }));
    await waitFor(() => expect(screen.getByText('operational')).toBeInTheDocument());
    expect(screen.getAllByText('Worker: ready').length).toBeGreaterThanOrEqual(1);

    // Journal tab shows real emitted entries.
    await user.click(screen.getByRole('tab', { name: /Journal \(/ }));
    expect((await screen.findAllByText('recovery_completed')).length).toBeGreaterThanOrEqual(1);

    // Workers tab displays explicit statuses without fake health score.
    await user.click(screen.getByRole('tab', { name: 'Workers' }));
    expect((await screen.findAllByText('PRAGMA quick_check')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('unsupported').length).toBeGreaterThanOrEqual(1);

    // Backoff tab.
    await user.click(screen.getByRole('tab', { name: 'Backoff' }));
    expect(screen.getByText(/Seed: #42/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resample' }));
    await waitFor(() => expect(screen.getByText(/Seed: #43/i)).toBeInTheDocument());

    // Circuits tab.
    await user.click(screen.getByRole('tab', { name: 'Circuits' }));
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
