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

describe('SDK Explorer (Phase 31)', () => {
  it('runs real @synclab/sdk lifecycle (init -> start -> create -> sync -> dispose), shows API/adapters/errors & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/sdk']);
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
      await screen.findByRole('heading', { name: 'SDK Explorer' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Initialize' }));
    await waitFor(() => expect(screen.getByText('ready')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Start / Resume' }));
    await waitFor(() => expect(screen.getByText('running')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Create record' }));
    await waitFor(() =>
      expect(screen.getByText('Created local record + outbox entry.')).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: 'Sync records' }));
    await waitFor(() => expect(screen.getByText('Sync cycle completed.')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Dispose' }));
    await waitFor(() => expect(screen.getByText('disposed')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'API Explorer' }));
    expect((await screen.findAllByText('createSyncClient')).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('tab', { name: 'Adapters & Runtime' }));
    expect(await screen.findByText('Node.js >= 22 LTS')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Error Reference' }));
    expect(await screen.findByText('OUTCOME_UNKNOWN')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
