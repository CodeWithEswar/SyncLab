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

describe('Network Conditions Studio (Phase 23)', () => {
  it('displays 85.5% unstable response estimate, runs response-loss replay demo (2 req -> 1 op -> 1 effect) & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/network']);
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
      await screen.findByRole('heading', { name: 'Network Conditions Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Unstable preset default: (1-0.10)*(1-0.05) = 85.5%
    expect(screen.getByText('85.5%')).toBeInTheDocument();
    expect(screen.getByText('14.5%')).toBeInTheDocument();

    // Run signature response-loss-after-commit interview demo
    await user.click(screen.getByRole('tab', { name: 'Response-Loss Lab' }));
    await user.click(screen.getByRole('button', { name: 'Run response-loss replay demo' }));
    await waitFor(() => expect(screen.getByText('2')).toBeInTheDocument());
    expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(2);

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
