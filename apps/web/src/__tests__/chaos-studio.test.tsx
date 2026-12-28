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

describe('Chaos Studio (Phase 24)', () => {
  it('compiles and runs The Network Partition Challenge, evaluates passed assertions, supports emergency stop & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/chaos']);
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
      await screen.findByRole('heading', { name: 'Chaos Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Compile & run flagship Network Partition Challenge
    await user.click(screen.getByRole('button', { name: 'Compile & run experiment' }));
    await waitFor(() => expect(screen.getByText('Verdict: passed')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Assertions & Report' }));
    expect(await screen.findByText('no_duplicate_effects')).toBeInTheDocument();
    expect(screen.getByText('inventory_equals')).toBeInTheDocument();
    expect(screen.getAllByText('passed').length).toBeGreaterThanOrEqual(4);

    // Emergency stop flips verdict to cancelled safely
    await user.click(screen.getByRole('button', { name: 'Emergency stop' }));
    await waitFor(() => expect(screen.getByText('Verdict: cancelled')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
