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

describe('Causality Studio (Phase 16)', () => {
  it('detects concurrent vector clocks, runs comparator presets, handles HLC regression & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/causality']);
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
      await screen.findByRole('heading', { name: 'Causality Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Generate independent local events on A and B -> concurrent
    await user.click(screen.getByRole('button', { name: 'Local event (A)' }));
    await user.click(screen.getByRole('button', { name: 'Local event (B)' }));
    await waitFor(() => expect(screen.getByText('concurrent')).toBeInTheDocument());

    // Switch to Causal Comparator and test Before preset
    await user.click(screen.getByRole('tab', { name: 'Causal Comparator' }));
    await user.click(screen.getByRole('button', { name: 'Before example' }));
    await waitFor(() => expect(screen.getByText('before')).toBeInTheDocument());

    // Switch to HLC lab and simulate -60s backward regression
    await user.click(screen.getByRole('tab', { name: 'Hybrid Logical Clock' }));
    await user.click(screen.getByRole('button', { name: 'Simulate -60s regression' }));
    await user.click(screen.getByRole('button', { name: 'Local HLC event' }));
    await waitFor(() => expect(screen.getByText(/physical clock regressed/i)).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
