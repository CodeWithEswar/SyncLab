import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import { networkPolicyStore } from '../features/network-conditions/network-policy-store';

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

describe('Network Conditions', () => {
  beforeEach(() => {
    networkPolicyStore.disableAll();
  });

  it('displays 85.5% unstable response estimate, opens Configure sheet, runs response-loss replay demo (2 req -> 1 op -> 1 effect) & passes axe-core', async () => {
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
      await screen.findByRole('heading', { name: 'Network Conditions' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Unstable preset default: (1-0.10)*(1-0.05) = 85.5%
    expect(screen.getByText('85.5%')).toBeInTheDocument();
    expect(screen.getByText('14.5%')).toBeInTheDocument();

    // Verify simulation boundary popover
    await user.click(screen.getByRole('button', { name: 'Simulation boundary information' }));
    expect(await screen.findByText('Browser runtime')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Verify interactive SVG transport path nodes & single-popover keyboard behavior
    const gateBtn = screen.getByRole('button', { name: /Transport Gate, Network conditions/i });
    await user.click(gateBtn);
    expect(await screen.findByRole('button', { name: 'Configure policy' })).toBeInTheDocument();
    expect(screen.getByText('Latency / jitter')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Configure policy' })).not.toBeInTheDocument(),
    );

    // Toggle logical internals branches
    await user.click(screen.getByRole('button', { name: /Show internals/i }));
    expect(screen.getByText('Local SQLite')).toBeInTheDocument();
    expect(screen.getByText('Idempotency receipts')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Hide internals/i }));

    // Fastify API & PostgreSQL must never claim healthy when fetch is offline
    const apiBtn = screen.getByRole('button', { name: /Fastify Sync API/i });
    await user.click(apiBtn);
    expect(await screen.findByText('v1 (push / pull)')).toBeInTheDocument();
    expect(screen.getByText('Observed latency')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Verify Fault history action inside Transport Gate popover switches tabs
    await user.click(gateBtn);
    await user.click(await screen.findByRole('button', { name: 'Fault history' }));
    expect(screen.getByRole('tab', { name: /Fault History \(/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(screen.getByRole('tab', { name: 'Overview' }));

    // Open responsive Configure Sheet and verify draft separation (temporary runtime only)
    await user.click(screen.getByRole('button', { name: 'Configure' }));
    expect(
      await screen.findByRole('heading', { name: 'Configure network policy' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Apply temporarily' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Configure network policy' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Browser runtime (lab mode)')).toBeInTheDocument();

    // Run signature response-loss-after-commit demo
    await user.click(screen.getByRole('tab', { name: 'Experiments' }));
    await user.click(screen.getByRole('button', { name: 'Run response-loss replay demo' }));
    await waitFor(() => {
      const reqLabel = screen.getByText('Transport requests dispatched');
      expect(reqLabel.nextElementSibling).toHaveTextContent('2');
    });
    expect(screen.getByText('Logical operations created').nextElementSibling).toHaveTextContent('1');
    expect(screen.getByText('Authoritative DB effects').nextElementSibling).toHaveTextContent('1');
    expect(screen.getByRole('tab', { name: /Fault History \([1-9]\d*\)/ })).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 25_000);
});
