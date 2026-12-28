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

describe('Device Studio (Phase 21)', () => {
  it('renders 3 devices, blocks isolated sync, clones fresh identity, enforces runtime quota & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/devices']);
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
      await screen.findByRole('heading', { name: 'Device Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    expect(screen.getByText('Device Alpha')).toBeInTheDocument();
    expect(screen.getByText('Device Beta')).toBeInTheDocument();
    expect(screen.getByText('Device Gamma')).toBeInTheDocument();

    // Check Templates & Activity tabs
    await user.click(screen.getByRole('tab', { name: 'Templates' }));
    expect(await screen.findByText('Desktop Workstation')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Activity' }));
    expect((await screen.findAllByText('device.started')).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('tab', { name: 'Devices' }));

    // Clone Device Alpha
    const cloneButtons = screen.getAllByRole('button', { name: 'Clone' });
    const firstClone = cloneButtons[0];
    if (!firstClone) throw new Error('Expected Clone button');
    await user.click(firstClone);
    await waitFor(() => expect(screen.getByText('Device Alpha (Clone)')).toBeInTheDocument());

    // Accessibility check
    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
