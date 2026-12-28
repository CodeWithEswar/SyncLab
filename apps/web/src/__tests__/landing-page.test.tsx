import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

function renderLanding(initialEntries: string[] = ['/']) {
  const router = createTestRouter(testConfig, initialEntries);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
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
}

describe('@synclab/web Phase 40-R3 Public Landing Page', () => {
  it('renders standalone landing page with verified metrics, SVG art, and zero fake claims', async () => {
    renderLanding(['/']);

    expect(
      await screen.findByRole('heading', { level: 1, name: /Break the network\./i }),
    ).toBeInTheDocument();
    expect(screen.getByText('57 / 57')).toBeInTheDocument();
    expect(screen.getByText('3.27×')).toBeInTheDocument();
    expect(screen.queryByText(/ApplicationShell/i)).not.toBeInTheDocument();
    expect(screen.getByText(/No fabricated users, stars, testimonials/i)).toBeInTheDocument();
  });

  it('redirects /landing and /welcome to / cleanly', async () => {
    renderLanding(['/landing']);
    expect(
      await screen.findByRole('heading', { level: 1, name: /Break the network\./i }),
    ).toBeInTheDocument();

    renderLanding(['/welcome']);
    expect(
      (await screen.findAllByRole('heading', { level: 1, name: /Break the network\./i })).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('advances @synclab/core demo steps and toggles duplicate-delivery idempotency', async () => {
    const user = userEvent.setup();
    renderLanding(['/']);

    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText('Step 1 / 7')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next step' }));
    expect(screen.getByText('Step 2 / 7')).toBeInTheDocument();
    expect(screen.getByText('Device A: offline')).toBeInTheDocument();

    // Default: idempotency enabled with 3x duplicate retries => invariant intact (70).
    expect(screen.getByText('Invariant intact')).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Toggle transactional idempotency' }));
    expect(screen.getByText('Invariant broken')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
  });

  it('switches architecture explorer and developer SDK/CLI code tabs', async () => {
    const user = userEvent.setup();
    renderLanding(['/']);

    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('tab', { name: 'Protocol & Faults' }));
    expect(
      await screen.findByText('Versioned operation envelopes with deterministic fingerprints'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '@synclab/cli' }));
    expect((await screen.findAllByText(/synclab doctor/)).length).toBeGreaterThanOrEqual(1);
  });

  it('supports keyboard toggling on FAQ accordion and non-modal Product dropdown', async () => {
    const user = userEvent.setup();
    renderLanding(['/']);

    await screen.findByRole('heading', { level: 1 });
    const faqButton = screen.getByRole('button', {
      name: 'Does SyncLab guarantee exactly-once network delivery?',
    });
    faqButton.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/cannot guarantee exactly-once delivery/i)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Product' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(document.body.hasAttribute('data-scroll-locked')).toBe(false);
  });

  it('passes axe-core semantic accessibility checks on the landing page', async () => {
    const { container } = renderLanding(['/']);
    await screen.findByRole('heading', { level: 1 });

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
