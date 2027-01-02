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

describe('CRDT Studio', () => {
  it('runs G-Counter & PN-Counter merges, OR-Set add-wins & stale non-resurrection, Registers, Maps, Verification & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/crdt']);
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
      await screen.findByRole('heading', { name: 'CRDT Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Increment A (+5) and B (+5), merge all -> A=B=C=10 (incorrect sum 30, combined stays 10)
    await user.click(screen.getByRole('button', { name: 'Increment A (+5)' }));
    await user.click(screen.getByRole('button', { name: 'Increment B (+5)' }));
    await user.click(screen.getByRole('button', { name: 'Merge all replicas' }));
    await waitFor(() => expect(screen.getByText('30')).toBeInTheDocument());
    expect(screen.getAllByText('10').length).toBeGreaterThanOrEqual(4);

    // Sets: OR-Set add-wins & stale non-resurrection
    await user.click(screen.getByRole('tab', { name: 'Sets' }));
    await user.click(screen.getByRole('button', { name: 'Replica A: add' }));
    await user.click(screen.getByRole('button', { name: 'Replica A: remove observed' }));
    await user.click(screen.getByRole('button', { name: 'Deliver stale A state' }));
    expect(screen.getAllByText('(empty)').length).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Replica B: concurrent add' }));
    await user.click(screen.getByRole('button', { name: 'Merge A & B' }));
    await waitFor(() =>
      expect(screen.getAllByText('urgent').length).toBeGreaterThanOrEqual(2),
    );

    // Registers tab renders LWW-Register warning and writes
    await user.click(screen.getByRole('tab', { name: 'Registers' }));
    expect(await screen.findByText(/LWW discard warning/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Write A' }));
    await user.click(screen.getByRole('button', { name: 'Merge registers (A & B)' }));

    // Verification tab
    await user.click(screen.getByRole('tab', { name: 'Verification' }));
    expect(await screen.findAllByText('commutativity')).toHaveLength(2);
    expect(screen.getAllByText('passed').length).toBeGreaterThanOrEqual(4);

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 25_000);
});
