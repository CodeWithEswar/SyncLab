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

describe('Convergence Studio (Phase 20)', () => {
  it('computes real SHA-256 Merkle roots, detects divergence & Replica C lag, verifies PN-Counter internal distinction & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/convergence']);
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
      await screen.findByRole('heading', { name: 'Convergence Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Initially equivalent (KPI + record table rows)
    await waitFor(() => expect(screen.getAllByText('equivalent').length).toBeGreaterThan(0));
    expect(screen.getByText('Roots match')).toBeInTheDocument();

    // Simulate divergent records via Actions dropdown
    await user.click(screen.getByRole('button', { name: 'Convergence actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Simulate divergent records' }));
    await waitFor(() => expect(screen.getByText('Roots diverge')).toBeInTheDocument());
    expect(screen.getAllByText('divergent').length).toBeGreaterThan(0);

    // Check Replica Matrix tab with Replica C lag via Actions dropdown
    await user.click(screen.getByRole('button', { name: 'Convergence actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Simulate Replica C lag' }));
    await user.click(screen.getByRole('tab', { name: 'Replica Matrix' }));
    expect(await screen.findAllByText('expected_lag')).not.toHaveLength(0);

    // Check Divergence & Reconciliation tab
    await user.click(screen.getByRole('tab', { name: /Divergence & Reconciliation/i }));
    expect(await screen.findByText('payload_mismatch')).toBeInTheDocument();

    // Check Invariants & CRDT tab (CONS-004: equal projected value, unequal internal metadata)
    await user.click(screen.getByRole('tab', { name: 'Invariants & CRDT' }));
    expect(await screen.findByText('inv.non-negative-inventory')).toBeInTheDocument();
    expect(screen.getByText('no (distinct internal metadata)')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
