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

describe('Chaos Studio (Phase 24)', () => {
  it('compiles and runs The Network Partition Challenge, evaluates passed assertions, supports emergency stop & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/chaos']);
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
      await screen.findByRole('heading', { name: 'Chaos Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    // Open Configure sheet and apply configuration
    await user.click(screen.getByRole('button', { name: 'Configure' }));
    expect(
      await screen.findByRole('heading', { name: 'Configure experiment' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Apply configuration' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Configure experiment' }),
      ).not.toBeInTheDocument(),
    );

    // Compile & run flagship Network Partition Challenge
    await user.click(screen.getByRole('button', { name: 'Compile & run experiment' }));
    await waitFor(() => expect(screen.getByText('Verdict: passed')).toBeInTheDocument());

    await user.click(screen.getByRole('tab', { name: 'Assertions & Report' }));
    expect((await screen.findAllByText('no_duplicate_effects')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('inventory_equals').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('passed').length).toBeGreaterThanOrEqual(4);

    // Verify Results tab renders real computed engine summary (100 - 10 - 20 = 70 on all 3 replicas)
    await user.click(screen.getByRole('tab', { name: 'Results' }));
    expect(await screen.findByText('Execution result summary')).toBeInTheDocument();
    expect(screen.getByText('alpha:70 · beta:70 · gamma:70')).toBeInTheDocument();
    expect(screen.getByText('Duplicates blocked')).toBeInTheDocument();

    // Emergency stop opens AlertDialog confirmation and flips verdict to cancelled safely
    await user.click(screen.getByRole('button', { name: 'Emergency stop' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    const confirmBtn = Array.from(confirmDialog.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Emergency stop',
    );
    expect(confirmBtn).toBeDefined();
    if (confirmBtn) await user.click(confirmBtn);
    await waitFor(() => expect(screen.getByText('Verdict: cancelled')).toBeInTheDocument());

    // Open History sheet
    await user.click(screen.getByRole('button', { name: 'Experiment history' }));
    expect(await screen.findByRole('heading', { name: 'Experiment history' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);
});
