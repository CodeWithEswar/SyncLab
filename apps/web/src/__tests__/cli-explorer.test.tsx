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

describe('CLI Explorer (Phase 32)', () => {
  it('builds benchmark command preview, shows reference/exit codes/recipes & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/cli']);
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
      await screen.findByRole('heading', { name: 'CLI Explorer' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        'synclab benchmark run offline-recovery --operations 10000 --devices 3 --seed 42',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'JSON' }));
    await waitFor(() =>
      expect(
        screen.getByText(
          'synclab benchmark run offline-recovery --operations 10000 --devices 3 --seed 42 --format json',
        ),
      ).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('tab', { name: 'Command Reference' }));
    expect(await screen.findByText('verify convergence')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Exit Codes' }));
    expect(await screen.findByText('130')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'CI Recipes' }));
    await waitFor(() => {
      const codes = Array.from(document.querySelectorAll('pre code')).map(
        (el) => el.textContent ?? '',
      );
      expect(codes.some((text) => /synclab doctor --non-interactive/i.test(text))).toBe(true);
    });

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
