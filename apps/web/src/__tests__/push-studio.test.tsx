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

function renderPushStudio() {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  const router = createTestRouter(TEST_CONFIG, ['/sync']);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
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
}

describe('Push Synchronization Studio (Phase 11)', () => {
  it('queues an operation, runs push synchronization, inspects receipts, and passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = renderPushStudio();

    expect(
      await screen.findByRole('heading', { name: 'Synchronization Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Interactive laboratory mode/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Queue local record' }));
    await waitFor(() => expect(screen.getByText('Pending: 1')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /Push Changes/i }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Receipts (1)' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('tab', { name: 'Change Log (1)' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Pull Changes' }));
    await waitFor(() => expect(screen.getByText('Cursor: #1')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  });
});
