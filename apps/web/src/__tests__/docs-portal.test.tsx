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

describe('Docs Portal & Algorithm Academy (Phase 35)', () => {
  it('runs real Lamport clock transitions, filters API/hooks/glossary, shows guarantees & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/docs']);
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
      await screen.findByRole(
        'heading',
        { name: 'SyncLab Docs & Algorithm Academy' },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();

    // Real Lamport local tick + send message (A: 0->1->2, B: max(0,2)+1 = 3)
    await user.click(screen.getByRole('button', { name: 'Local event (Device A)' }));
    await waitFor(() => expect(screen.getByText(/L_next = 0 \+ 1 = 1/)).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(screen.getByText(/max\(0, 2\) \+ 1 = 3/)).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'SDK & React Reference' }));
    expect(await screen.findByText('createSyncClient')).toBeInTheDocument();
    expect(screen.getByText('useCollection')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Guarantees & Limits' }));
    expect(
      await screen.findByText(/Never claims exactly-once network delivery/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Glossary' }));
    expect(await screen.findByText('Merkle Tree')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
