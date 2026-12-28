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

describe('React Integration Studio (Phase 33)', () => {
  it('models selective vs global re-renders, runs live <SyncProvider> hooks, lists hook registry & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/react']);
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
      await screen.findByRole('heading', { name: 'React Integration Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Global context: 1 create_task => 4 total modelled re-renders
    await user.click(screen.getByRole('button', { name: 'Create task' }));
    expect(screen.getByText('Total modelled re-renders: 4')).toBeInTheDocument();

    // Selective subscriptions: 1 create_task => 2 total modelled re-renders
    await user.click(screen.getByRole('button', { name: 'Selective subscriptions' }));
    await user.click(screen.getByRole('button', { name: 'Create task' }));
    expect(screen.getByText('Total modelled re-renders: 2')).toBeInTheDocument();

    // Live <SyncProvider> sandbox
    await user.click(screen.getByRole('tab', { name: 'Live Hooks Sandbox' }));
    await waitFor(() => expect(screen.getByText('lifecycle: running')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Create reactive task' }));
    expect(await screen.findByText(/react-task-1: Reactive task 1/)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Hook Explorer' }));
    expect(await screen.findByText('useCollection')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
