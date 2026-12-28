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

describe('Observability Command Center (Phase 29)', () => {
  it('calculates 99.750% / 50.0% SLO budget, shows metric registry, honest health, alert ack & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/observability']);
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
        { name: 'Observability Command Center' },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();

    expect(screen.getByText('99.750%')).toBeInTheDocument();
    expect(screen.getByText('50.0%')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '99.9%' }));
    await waitFor(() => expect(screen.getByText('SLO: exhausted')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Metric Registry' }));
    expect(await screen.findByText('synclab.operations.created')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'System Health' }));
    expect(await screen.findByText('not-configured')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Alert Lifecycle' }));
    expect(await screen.findByText('no-data')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Acknowledge queue alert' }));
    await waitFor(() => expect(screen.getByText('acknowledged')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
