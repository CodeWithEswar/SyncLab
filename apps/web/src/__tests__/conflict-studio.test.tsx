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
  HTMLElement.prototype.scrollIntoView = () => {};
}

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

describe('Conflict & Resolution Studio (Phases 17–18)', () => {
  it('runs conflict presets, previews inventory operation-based merge (70), checks constraint block & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/conflicts']);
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
        { name: 'Conflict & Resolution Studio' },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();

    expect(screen.getAllByText('overlapping_field_changes').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('combobox', { name: 'Conflict scenario' }));
    await user.click(await screen.findByRole('option', { name: 'Different fields' }));
    await waitFor(() =>
      expect(screen.getAllByText('non_overlapping_field_changes').length).toBeGreaterThan(0),
    );

    await user.click(screen.getByRole('combobox', { name: 'Conflict scenario' }));
    await user.click(await screen.findByRole('option', { name: 'Update / Delete' }));
    await waitFor(() =>
      expect(screen.getAllByText('concurrent_update_delete').length).toBeGreaterThan(0),
    );

    // Switch to Resolution Laboratory tab and verify 100 - 10 - 20 = 70
    await user.click(screen.getByRole('tab', { name: 'Resolution Laboratory' }));
    expect(await screen.findByText('proposed')).toBeInTheDocument();
    expect(screen.getByText('70')).toBeInTheDocument();

    // Change Device A delta to -90 -> combined -110 exceeds 100 -> blocked!
    const deltaAInput = screen.getByLabelText('Device A delta');
    await user.clear(deltaAInput);
    await user.type(deltaAInput, '-90');
    await waitFor(() => expect(screen.getByText('blocked')).toBeInTheDocument());

    // Switch to Phase 26 Visual Merge Studio (Conflict CF-0082, Undo/Redo, Stale v13 guard)
    await user.click(screen.getByRole('tab', { name: 'Visual Merge Studio' }));
    expect(
      await screen.findByRole('heading', { name: 'Conflict CF-0082 — Four-Way Visual Merge' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Accept local — In progress' }));
    await user.click(screen.getByRole('button', { name: 'Validate resolution preview' }));
    await waitFor(() => expect(screen.getByText('Preview status: ready')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Simulate concurrent v13' }));
    await user.click(screen.getByRole('button', { name: 'Validate resolution preview' }));
    await waitFor(() => expect(screen.getByText('Preview status: stale')).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 25_000);
});
