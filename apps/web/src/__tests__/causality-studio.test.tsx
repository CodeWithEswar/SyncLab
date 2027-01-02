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

describe('Causality Studio', () => {
  async function openStudio() {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const router = createTestRouter(TEST_CONFIG, ['/causality']);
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
      await screen.findByRole('heading', { name: 'Causality Studio' }, { timeout: 8000 }),
    ).toBeInTheDocument();

    return { user, container };
  }

  it('inspects delivered events, steps through a chain and isolates project view', async () => {
    const { user } = await openStudio();
    expect(screen.getByRole('radio', { name: 'Lab' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Run 3-device chain' }));
    expect(screen.getByText('5 events · 2 messages')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByText('#1 · Create item (A)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'End walkthrough' }));
    await user.click(screen.getByRole('button', { name: /Send A → B, sequence 2/ }));
    await user.click(screen.getByRole('button', { name: 'Go to receive #3' }));
    expect(screen.getByRole('button', { name: /Receive A → B, sequence 3/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('radio', { name: 'List' }));
    expect(screen.getByText('Resulting clock')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next event' }));
    expect(screen.getByRole('button', { name: 'Go to receive #5' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close inspector' }));
    await user.click(screen.getByRole('radio', { name: 'Graph' }));
    await user.click(screen.getByRole('button', { name: 'Reset lab' }));
    await user.click(screen.getByRole('button', { name: 'Queue pending' }));
    expect(screen.getByText('1 event · 1 message')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sequence 2/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Deliver msg-1' }));
    expect(screen.getByText('2 events · 1 message')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Deliver A → B, sequence 2/ })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Project' }));
    expect(screen.getByText('Sign in to inspect project causality')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Lab' }));
    expect(screen.getByText('2 events · 1 message')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset lab' }));

    vi.unstubAllGlobals();
  }, 25_000);

  it('advances sender on send, avoids fabricating receive on drop, detects concurrency, runs comparator & HLC regression, and passes axe-core', async () => {
    const { user, container } = await openStudio();
    // Generate independent local events on A and B -> concurrent
    await user.click(screen.getByRole('button', { name: 'Local event (A)' }));
    await user.click(screen.getByRole('button', { name: 'Local event (B)' }));
    await waitFor(() => expect(screen.getAllByText('concurrent').length).toBeGreaterThanOrEqual(1));

    // Reset and verify fixed send-event semantics (A advances to [1,0,0], B advances to [1,1,0])
    await user.click(screen.getByRole('button', { name: 'Reset lab' }));
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(screen.getAllByText('[1, 0, 0]').length).toBeGreaterThanOrEqual(1));
    expect(screen.getAllByText('[1, 1, 0]').length).toBeGreaterThanOrEqual(1);

    // Dropped message increments sender (A -> [2,0,0]) without changing receiver (B stays [1,1,0])
    await user.click(screen.getByRole('button', { name: 'Drop message' }));
    await waitFor(() => expect(screen.getAllByText('[2, 0, 0]').length).toBeGreaterThanOrEqual(1));
    expect(screen.getAllByText('[1, 1, 0]').length).toBeGreaterThanOrEqual(1);

    // Switch to Causal Comparator and test Before preset
    await user.click(screen.getByRole('tab', { name: 'Causal Comparator' }));
    await user.click(screen.getByRole('button', { name: 'Before example' }));
    await waitFor(() => expect(screen.getAllByText('before').length).toBeGreaterThanOrEqual(1));

    // Switch to HLC lab and simulate -60s backward regression
    await user.click(screen.getByRole('tab', { name: 'Hybrid Logical Clock' }));
    await user.click(screen.getByRole('button', { name: 'Simulate -60s regression' }));
    await user.click(screen.getByRole('button', { name: 'Local HLC event' }));
    await waitFor(() => expect(screen.getByText(/physical clock regressed/i)).toBeInTheDocument());

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 25_000);
});
