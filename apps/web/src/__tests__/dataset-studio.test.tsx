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

if (!HTMLElement.prototype.hasPointerCapture) {
  HTMLElement.prototype.hasPointerCapture = () => false;
}
if (!HTMLElement.prototype.scrollIntoView) {
  HTMLElement.prototype.scrollIntoView = vi.fn();
}

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

describe('Dataset & Transaction Studio (Phase 25)', () => {
  it('runs concurrent inventory & overselling scenarios, exact double-entry ledger + lost-ack retry, synthetic preview & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/datasets']);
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
        { name: 'Dataset & Transaction Studio' },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();

    // Inventory Lab: concurrent valid sales (100 - 10 - 20 = 70)
    await user.click(screen.getByRole('button', { name: 'Run scenario' }));
    await waitFor(() => expect(screen.getByText('70 units')).toBeInTheDocument());

    // Inventory Lab: switch scenario to overselling (70 / 50 -> 30 remaining, second rejected)
    await user.click(screen.getByRole('combobox', { name: 'Inventory scenario' }));
    await user.click(await screen.findByRole('option', { name: 'Concurrent overselling' }));
    await user.click(screen.getByRole('button', { name: 'Run scenario' }));
    await waitFor(() => expect(screen.getByText('30 units')).toBeInTheDocument());
    expect(screen.getByText('rejected')).toBeInTheDocument();

    // Financial Ledger: lost-ack retry returns duplicate with exact INR 9000.00 / INR 1000.00
    await user.click(screen.getByRole('tab', { name: 'Financial Ledger' }));
    await user.click(await screen.findByRole('button', { name: 'Run scenario' }));
    await waitFor(() => expect(screen.getByText('INR 9000.00')).toBeInTheDocument());
    expect(screen.getByText('INR 1000.00')).toBeInTheDocument();
    expect(screen.getByText('duplicate')).toBeInTheDocument();

    // Templates tab: Grid/List toggle, search empty state, and TemplateInspector viewer
    await user.click(screen.getByRole('tab', { name: 'Templates' }));
    expect(await screen.findByText('7 templates')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'List view' }));
    expect(screen.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Grid view' }));
    expect(screen.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'View Inventory Studio' }));
    expect(await screen.findByText('Required collections')).toBeInTheDocument();
    expect(screen.getByText('inventory.reserve')).toBeInTheDocument();
    expect(screen.getByText('inventory.non_negative')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open in Inventory Lab' }));
    expect(await screen.findByRole('combobox', { name: 'Inventory scenario' })).toBeInTheDocument();

    // Synthetic & Import tab
    await user.click(screen.getByRole('tab', { name: 'Synthetic & Import' }));
    expect(await screen.findByText(/VALID \(2 rows\)/)).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 25_000);
});
