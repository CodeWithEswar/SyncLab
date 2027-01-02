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

describe('Deterministic Time Machine (Phase 28)', () => {
  it('reconstructs SIM-0028 forward/backward, verifies snapshot checksums, creates immutable fork & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/time-machine']);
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
      await screen.findByRole('heading', { name: 'Time Machine' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('Snapshot: verified')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'End' }));
    await waitFor(() => expect(screen.getAllByText('70').length).toBeGreaterThanOrEqual(3));

    await user.click(screen.getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(screen.getAllByText('100').length).toBeGreaterThanOrEqual(3));

    await user.click(screen.getByRole('button', { name: 'Fork experiment' }));
    await user.click(await screen.findByRole('button', { name: 'Create isolated fork' }));
    expect(await screen.findByText(/Isolated fork created: SIM-0028-FORK-1/)).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
