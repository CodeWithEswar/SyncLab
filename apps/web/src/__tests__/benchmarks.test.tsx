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

describe('Benchmark Studio (Phase 30)', () => {
  it('renders capacity simulator (600/6,000/10.0s), suites, live Algorithm Arena, regression comparator & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/benchmarks']);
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
      await screen.findByRole('heading', { name: 'Benchmark Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    expect(screen.getAllByText('600').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('6,000')).toBeInTheDocument();
    expect(screen.getByText('10.0s')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Benchmark Suites' }));
    expect(await screen.findByText(/quick-micro-100/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Algorithm Arena' }));
    await user.click(screen.getByRole('button', { name: 'Run algorithm benchmark' }));
    expect((await screen.findAllByText(/Passed|Inconclusive/)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Execution timeline/i })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Regression Policy' }));
    expect(screen.getByText('within_tolerance')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Correctness: PASS' }));
    await waitFor(() => expect(screen.getByText('confirmed_policy_violation')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
