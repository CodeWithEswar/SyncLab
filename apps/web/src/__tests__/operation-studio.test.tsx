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

describe('Operation & Queue Inspector (Phase 27)', () => {
  it('runs op_8f21 lost-ack recovery (90 inventory, 1 server effect), verifies redacted headers, DLQ planner & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/operations']);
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
        { name: 'Operation & Queue Inspector' },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Persist local operation' }));
    await user.click(screen.getByRole('button', { name: 'Dispatch operation' }));
    await waitFor(() => expect(screen.getByText('outcome_unknown')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Reconcile lost acknowledgement' }));
    await user.click(screen.getByRole('button', { name: 'Apply receipt locally' }));
    await waitFor(() => expect(screen.getByText('90')).toBeInTheDocument());
    expect(screen.getByText('acknowledged')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Request & Redaction' }));
    expect(await screen.findAllByText(/\[REDACTED\]/)).not.toHaveLength(0);

    await user.click(screen.getByRole('tab', { name: 'Dead Letter Recovery' }));
    expect(await screen.findByText('yes (linked)')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Trace Explorer' }));
    expect(await screen.findByText(/complete-for-recorded-boundary/)).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
