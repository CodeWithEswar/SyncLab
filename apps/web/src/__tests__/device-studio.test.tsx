import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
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
  it('registers, runs, isolates and duplicates a device with confirmation and passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    localStorage.removeItem('synclab.devices.v1.guest-local');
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

    expect(screen.getByText('No registered devices.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Register device' }));
    await user.type(screen.getByLabelText('Device name'), 'Device Alpha');
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Register device' }),
    );
    await user.click(await screen.findByRole('button', { name: 'Start' }));
    await user.click(screen.getByRole('button', { name: 'Actions for Device Alpha' }));
    await user.click(await screen.findByText('Isolate transport'));
    expect(screen.getByText('running')).toBeInTheDocument();
    expect(screen.getByText('isolated')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Inspect' }));
    await user.click(await screen.findByRole('tab', { name: 'Queue' }));
    await user.click(await screen.findByRole('button', { name: 'Add record' }));
    const queueTabAfterAdd = screen.getByRole('tabpanel', { name: 'Queue' });
    await waitFor(() => {
      expect(within(queueTabAfterAdd).getByText('Pending').nextElementSibling).toHaveTextContent(
        '1',
      );
    });
    expect(within(queueTabAfterAdd).getByText('Unknown').nextElementSibling).toHaveTextContent('0');
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Back to devices' }));
    await user.click(screen.getByRole('button', { name: 'Actions for Device Alpha' }));
    await user.click(await screen.findByText('Restore transport'));
    await user.click(screen.getByRole('button', { name: 'Inspect' }));
    await user.click(await screen.findByRole('tab', { name: 'Queue' }));
    await user.click(await screen.findByRole('button', { name: 'Sync now' }));
    const queueTabAfterSync = screen.getByRole('tabpanel', { name: 'Queue' });
    await waitFor(() => {
      expect(within(queueTabAfterSync).getByText('Receipts').nextElementSibling).toHaveTextContent(
        '1',
      );
      expect(
        within(queueTabAfterSync).getByText('Change cursor').nextElementSibling,
      ).toHaveTextContent('#1');
    });
    expect(within(queueTabAfterSync).getByText('Leases').nextElementSibling).toHaveTextContent('0');
    expect(
      within(queueTabAfterSync).getByText('Dead letters').nextElementSibling,
    ).toHaveTextContent('0');
    await user.click(screen.getByRole('button', { name: 'Back to devices' }));
    // Check Templates & Activity tabs
    await user.click(screen.getByRole('tab', { name: 'Templates' }));
    expect(await screen.findByText('Desktop Workstation')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Activity' }));
    expect((await screen.findAllByText('Started')).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('tab', { name: 'Devices' }));

    // Clone Device Alpha
    await user.click(screen.getByRole('button', { name: 'Actions for Device Alpha' }));
    await user.click(await screen.findByText('Duplicate configuration'));
    expect(await screen.findByDisplayValue('Device Alpha (Clone)')).toBeInTheDocument();
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Register device' }),
    );
    await waitFor(() => expect(screen.getByText('Device Alpha (Clone)')).toBeInTheDocument());

    const rows = JSON.parse(localStorage.getItem('synclab.devices.v1.guest-local') ?? '[]') as {
      replica_id: string;
    }[];
    expect(new Set(rows.map((r) => r.replica_id)).size).toBe(2);
    // Accessibility check
    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
