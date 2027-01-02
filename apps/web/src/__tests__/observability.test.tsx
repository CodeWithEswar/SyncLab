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
  it('renders overview-first honest telemetry, SLO simulator sheet, metric explorer, services, alerts & passes axe-core', async () => {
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
      await screen.findByRole('heading', { name: 'Observability' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Missing observations never fabricate percentages or zeros.
    expect(screen.getByText('Awaiting monitoring history')).toBeInTheDocument();
    expect(await screen.findByText('Awaiting historical telemetry')).toBeInTheDocument();

    // Progressive disclosure: open dedicated SLO simulator Sheet.
    await user.click(screen.getByRole('button', { name: 'Open simulator' }));
    expect(await screen.findByText('99.750%')).toBeInTheDocument();
    expect(screen.getAllByText('50.0%').length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getByRole('button', { name: '99.9%' }));
    await waitFor(() => expect(screen.getByText('SLO: exhausted')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Done' }));

    // Explore registered metrics in DataTable.
    await user.click(screen.getByRole('tab', { name: 'Metric Explorer' }));
    expect(await screen.findByText('synclab.operations.created')).toBeInTheDocument();

    // Inspect honest service health states.
    await user.click(screen.getByRole('tab', { name: 'Services' }));
    expect(await screen.findByText('Not configured')).toBeInTheDocument();

    // Alerts evaluate honestly to No data by default; sample preview demonstrates ack transition.
    await user.click(screen.getByRole('tab', { name: 'Alerts' }));
    expect((await screen.findAllByText('No data')).length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getByRole('button', { name: 'Preview sample' }));
    expect(await screen.findByText('Sample')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actions for sample-queue-backlog' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Acknowledge' }));
    await waitFor(() => expect(screen.getByText('Acknowledged')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
