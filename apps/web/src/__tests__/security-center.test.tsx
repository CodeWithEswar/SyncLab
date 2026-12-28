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

describe('Security Command Center (Phase 36)', () => {
  it('defaults to verification incomplete (12 unknown), toggles gate status, displays P36-RLS-01 & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/security']);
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
      await screen.findByRole('heading', { name: 'Security Command Center' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    expect(screen.getByText('verification incomplete')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cycle Authentication verification' }));
    await waitFor(() => expect(screen.getByText('11')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Verified Audit Log' }));
    expect(await screen.findByText('P36-RLS-01')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
