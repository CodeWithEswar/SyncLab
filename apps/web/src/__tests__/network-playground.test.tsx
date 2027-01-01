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

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

beforeAll(() => {
  // jsdom does not implement SVG text measurement for React Flow edge labels.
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

describe('Network Playground (Phase 22)', () => {
  it('renders React Flow topology with real infrastructure nodes, executes accessible device controls, updates traffic console & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    localStorage.setItem(
      'synclab.devices.v1.guest-local',
      JSON.stringify([
        {
          id: crypto.randomUUID(),
          incarnation_id: crypto.randomUUID(),
          replica_id: 'rep-test',
          name: 'Test device',
          device_profile: 'mobile',
          created_at: new Date().toISOString(),
          created_by: 'guest-local',
          metadata: {},
          workspace_id: '00000000-0000-4000-8000-000000000001',
          project_id: '00000000-0000-4000-8000-000000000002',
        },
      ]),
    );
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/playground']);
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
      await screen.findByRole('heading', { name: 'Network Playground' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Real infrastructure nodes projected
    expect(screen.getByText('Transport Gate')).toBeInTheDocument();
    expect(screen.getByText('Fastify Sync API')).toBeInTheDocument();
    expect(screen.getByText('Supabase PostgreSQL')).toBeInTheDocument();

    expect(container.querySelectorAll('.react-flow__edge-path')).toHaveLength(3);
    expect(screen.queryByLabelText('Close inspector')).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Pan (H)'));
    expect(screen.getByLabelText('Pan (H)')).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('v');
    expect(screen.getByLabelText('Select (V)')).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('?');
    expect(await screen.findByText('Tools & Selection')).toBeInTheDocument();
    expect(screen.getByText('Temporary pan (hold)')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByLabelText('Fullscreen'));
    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('Fullscreen')).toBeInTheDocument();
    // Accessible non-canvas control table works (TOP-022)
    await user.click(screen.getByRole('tab', { name: /Accessible Node List/ }));
    expect(screen.getAllByText('Test device').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Isolate' }));

    // Traffic console reflects real event
    await user.click(screen.getByRole('tab', { name: /Live Traffic Console/ }));
    await waitFor(() => expect(screen.getByText(/transport_isolated/)).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
