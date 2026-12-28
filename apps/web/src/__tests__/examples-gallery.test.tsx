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

describe('Real-World Applications Gallery (Phase 34)', () => {
  it('runs Inventory (70 vs oversell 20), live Tasks (@synclab/react), ₹5,000 Ledger, Notes & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/examples']);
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
      await screen.findByRole('heading', { name: 'Real-World Applications' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Default validated inventory: 100 - 10 - 20 = 70
    expect(screen.getByText('70')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load overselling (80 + 40)' }));
    await waitFor(() => {
      expect(screen.getAllByText('20').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/Overselling prevented/i)).toBeInTheDocument();
    });

    // Live Tasks via @synclab/react
    await user.click(screen.getByRole('tab', { name: 'Tasks' }));
    await user.click(screen.getByRole('button', { name: 'Add task' }));
    expect(await screen.findByText('Review inventory reconciliation')).toBeInTheDocument();

    // Ledger lost-ack & reversal
    await user.click(screen.getByRole('tab', { name: 'Financial Ledger' }));
    expect(await screen.findByText('duplicate')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Apply compensating reversal' }));
    await waitFor(() => expect(screen.getByText('reversed')).toBeInTheDocument());

    // Notes conservative conflict
    await user.click(screen.getByRole('tab', { name: 'Notes' }));
    expect(await screen.findByText('Body conflict detected')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
