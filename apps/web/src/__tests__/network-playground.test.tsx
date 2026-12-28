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

    // Accessible non-canvas control table works (TOP-022)
    await user.click(screen.getByRole('tab', { name: /Accessible Node List/ }));
    const addButtons = screen.getAllByRole('button', { name: '+ Record' });
    if (!addButtons[0]) throw new Error('Expected + Record button');
    await user.click(addButtons[0]);

    // Traffic console reflects real event
    await user.click(screen.getByRole('tab', { name: /Live Traffic Console/ }));
    await waitFor(() => expect(screen.getByText('outbox_queued')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
