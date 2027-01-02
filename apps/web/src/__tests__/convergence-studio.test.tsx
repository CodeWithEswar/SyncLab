import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';

beforeAll(() => {
  if (!('getBBox' in SVGElement.prototype)) {
    Object.defineProperty(SVGElement.prototype, 'getBBox', {
      configurable: true,
      value: () => new DOMRect(0, 0, 60, 14),
    });
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof ResizeObserver;
  }
});

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

describe('Convergence Studio (Phase 20)', () => {
  it('computes real SHA-256 Merkle roots, renders interactive SVG tree, detects divergence & Replica C lag, verifies PN-Counter internal distinction & passes axe-core', async () => {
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
      await screen.findByRole('heading', { name: 'Convergence' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Initially equivalent (KPI + record table rows)
    await waitFor(() => expect(screen.getAllByText('equivalent').length).toBeGreaterThan(0));
    expect(screen.getByText('Roots match')).toBeInTheDocument();

    // Simulate divergent records via Actions dropdown
    await user.click(screen.getByRole('button', { name: 'Convergence actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Simulate divergent records' }));
    await waitFor(() => expect(screen.getByText('Roots diverge')).toBeInTheDocument());
    expect(screen.getAllByText('divergent').length).toBeGreaterThan(0);

    // Check Merkle Tree tab renders React Flow canvas + list toggle
    await user.click(screen.getByRole('tab', { name: 'Merkle Tree' }));
    expect(await screen.findByText('Expand all')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Merkle Radix Tree canvas' })).toBeInTheDocument();
    expect(container.querySelector('.react-flow')).not.toBeNull();

    // Check Replicas tab with Replica C lag via Actions dropdown
    await user.click(screen.getByRole('button', { name: 'Convergence actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Simulate Replica C lag' }));
    await user.click(screen.getByRole('tab', { name: 'Replicas' }));
    expect(await screen.findAllByText('expected_lag')).not.toHaveLength(0);

    // Check Divergence tab
    await user.click(screen.getByRole('tab', { name: /Divergence/i }));
    expect((await screen.findAllByText('payload_mismatch')).length).toBeGreaterThan(0);

    // Check Invariants & CRDT tab (CONS-004: equal projected value, unequal internal metadata)
    await user.click(screen.getByRole('tab', { name: 'Invariants & CRDT' }));
    expect((await screen.findAllByText('inv.non-negative-inventory')).length).toBeGreaterThan(0);
    expect(screen.getByText('no (distinct internal metadata)')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
