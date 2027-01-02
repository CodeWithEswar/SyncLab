import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

describe('@synclab/web Mutations Studio', () => {
  it('commits atomic create via Sheet -> outbox entry, preserves MUT-027, and passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(testConfig, ['/mutations']);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { container } = render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <QueryClientProvider client={queryClient}>
                <AuthProvider config={testConfig} clientOverride={null}>
                  <RouterProvider router={router} />
                </AuthProvider>
              </QueryClientProvider>
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Mutations' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Execution mode details/i })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(3);

    // Open Create record Sheet and submit
    const createButtons = screen.getAllByRole('button', { name: /Create record/i });
    await user.click(createButtons[0] as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Create record' }));

    expect((await screen.findAllByText('Pending sync')).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('v1').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('unsynced').length).toBeGreaterThanOrEqual(1);

    // Verify Outbox tab shows the immutable envelope
    await user.click(screen.getByRole('tab', { name: 'Outbox' }));
    expect(await screen.findByRole('button', { name: 'Envelope' })).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  });
});
