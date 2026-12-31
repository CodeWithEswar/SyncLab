import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
// Compile the lazy route with the other test imports so the render deadline measures UI work.
// The real router still resolves the route, redirects and Suspense boundary in every test.
import '../features/landing/LandingPage';
import { APP_ROUTES } from '../app/registry/routes';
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
    expect(await screen.findByRole('menu', { name: 'Product navigation' })).toBeInTheDocument();
    expect(screen.getByText('Test & Simulate')).toBeInTheDocument();
    expect(document.body.hasAttribute('data-scroll-locked')).toBe(false);
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Developers' }));
    const devMenu = await screen.findByRole('menu', { name: 'Developers navigation' });
    expect(await within(devMenu).findByText('Documentation')).toBeInTheDocument();
    expect(document.body.hasAttribute('data-scroll-locked')).toBe(false);
  });

  it('renders clean Convergence Network graphic, capability strip, and auth-aware header', async () => {
    renderLanding(['/']);

    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText('Offline-first storage')).toBeInTheDocument();
    expect(screen.getByText('Idempotent operations')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Launch app' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: /Illustrative radial distributed replica network centered on the SyncLab logo/i,
      }),
    ).toBeInTheDocument();

    // Infinite technology marquee checks: real stack, no Playwright, single accessible list, clean header without pause button
    expect(screen.getByText('Powered by modern developer technologies')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'TypeScript — Language' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'SQLite — Local Database' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Playwright/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Pause technology marquee' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('list', { name: 'Core technologies powering SyncLab' }),
    ).toHaveLength(1);
    expect(
      screen.queryByRole('group', { name: 'Illustrative network state sequence' }),
    ).not.toBeInTheDocument();
  });

  it('renders Animated Engineering Workflow Showcase with manual selection, keyboard nav, and pause/resume', async () => {
    const user = userEvent.setup();
    renderLanding(['/']);

    await screen.findByRole('heading', { level: 1 });
    expect(
      screen.getByRole('heading', { name: /Building blocks\s*for resilient workflows/i }),
    ).toBeInTheDocument();

    const buildTrigger = screen.getByRole('button', { name: 'Build' });
    const simTrigger = screen.getByRole('button', { name: 'Simulate' });
    expect(buildTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(simTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: 'Explore the SDK' })).toHaveAttribute('href', '/sdk');

    // Manual selection updates expanded stage & link
    await user.click(simTrigger);
    expect(simTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(buildTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(await screen.findByRole('link', { name: 'Explore Chaos Studio' })).toHaveAttribute(
      'href',
      '/chaos',
    );

    // Keyboard ArrowDown moves cleanly to Synchronize
    simTrigger.focus();
    await user.keyboard('{ArrowDown}');
    const syncTrigger = screen.getByRole('button', { name: 'Synchronize' });
    expect(syncTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(syncTrigger).toHaveFocus();
    expect(await screen.findByRole('link', { name: 'Explore Sync Studio' })).toHaveAttribute(
      'href',
      '/sync',
    );

    // Hovering the section card does not pause auto-play or flip the control to play
    const workflowSection = screen
      .getByRole('heading', { name: /Building blocks\s*for resilient workflows/i })
      .closest('section');
    expect(workflowSection).not.toBeNull();
    if (workflowSection) {
      await user.hover(workflowSection);
    }
    const pauseBtn = screen.getByRole('button', {
      name: /Pause workflow playback at Synchronize/i,
    });
    expect(pauseBtn).toHaveAttribute('aria-pressed', 'false');

    // Pause & resume playback control preserves explicit user state
    await user.click(pauseBtn);
    expect(
      screen.getByRole('button', { name: /Resume workflow playback from Synchronize/i }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the tools, studios and example directory linked to available routes', async () => {
    renderLanding();
    const main = within(await screen.findByRole('main'));
    const routes = APP_ROUTES.filter((route) => route.availability === 'available').map(
      (route) => route.path,
    );
    for (const link of main.getAllByRole('link')) {
      expect(routes).toContain(link.getAttribute('href'));
    }
    const tools = within(main.getByRole('region', { name: 'Developer tools' }));
    expect(tools.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/sdk',
      '/react',
      '/cli',
      '/protocol',
    ]);
    expect(main.getByRole('link', { name: 'Launch playground' })).toHaveAttribute(
      'href',
      '/playground',
    );
    expect(main.getByRole('link', { name: 'Launch SyncLab' })).toHaveAttribute('href', '/overview');
  });

  it('keeps the 3D stack and the technology rail running without a pause button', async () => {
    renderLanding();
    const hero = within(await screen.findByRole('region', { name: 'SyncLab introduction' }));
    const stack = hero.getByRole('img', { name: /three-dimensional stack/ });
    const rail = hero.getByRole('list').parentElement;
    expect(stack).toHaveAttribute('data-playing', 'true');
    expect(rail).toHaveAttribute('data-paused', 'false');
    expect(hero.queryByRole('button', { name: 'Pause hero animations' })).not.toBeInTheDocument();
    expect(hero.queryByRole('button', { name: 'Resume hero animations' })).not.toBeInTheDocument();
  });

  it('renders illustrated studio cards without per-card pause controls', async () => {
    renderLanding();
    const main = within(await screen.findByRole('main'));
    const cards = main.getAllByRole('article');
    expect(cards).toHaveLength(6);
    const storage = within(main.getByRole('article', { name: 'Keep working offline' }));
    const storageSvg = storage.getByRole('img', { name: /SQLite while offline/i });
    expect(storageSvg).toBeVisible();
    expect(storageSvg.parentElement).toHaveAttribute('data-running', 'true');
    expect(main.queryByRole('button', { name: 'Pause illustration' })).not.toBeInTheDocument();
    expect(main.queryByRole('button', { name: 'Resume illustration' })).not.toBeInTheDocument();
  });

  it('keeps offline checklist changes on the phone until reconnecting', async () => {
    const user = userEvent.setup();
    renderLanding();
    const preview = within(await screen.findByRole('region', { name: 'Take a device offline' }));
    const laptop = preview.getByRole('group', { name: 'Laptop checklist' });
    const map = preview.getByRole('button', { name: 'Map' });
    await user.click(map);
    expect(map).toHaveAttribute('aria-pressed', 'true');
    expect(laptop).toHaveTextContent('Map incomplete');
    expect(preview.getByRole('status')).toHaveTextContent('1 change offline');
    await user.click(preview.getByRole('button', { name: 'Reconnect' }));
    expect(laptop).toHaveTextContent('Map complete');
    await user.click(map);
    expect(laptop).toHaveTextContent('Map incomplete');
    await user.click(preview.getByRole('button', { name: 'Disconnect' }));
    await user.click(map);
    await user.click(map);
    expect(preview.getByRole('status')).toHaveTextContent('Phone offline');
  });

  it('compares both recorded SQLite workloads and labels the code and architecture tabs', async () => {
    const user = userEvent.setup();
    renderLanding();
    const bench = within(await screen.findByRole('region', { name: 'Less work for SQLite' }));
    expect(bench.getByText('14.35 ms')).toBeVisible();
    expect(bench.getByText('4.39 ms')).toBeVisible();
    await user.click(bench.getByRole('button', { name: 'Reads' }));
    expect(bench.getByText('21.41 ms')).toBeVisible();
    expect(bench.getByText('16.76 ms')).toBeVisible();
    expect(bench.getByRole('button', { name: 'Reads' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('tablist', { name: 'Architecture layers' })).toBeVisible();
    expect(screen.getByRole('tablist', { name: 'Code examples' })).toBeVisible();
  });

  it('opens footer groups and returns focus to the top with the configured motion preference', async () => {
    renderLanding();
    const user = userEvent.setup();
    const footer = within(await screen.findByRole('contentinfo'));
    const product = footer.getByRole('button', { name: 'Product links' });
    await user.click(product);
    expect(product).toHaveAttribute('aria-expanded', 'true');
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    try {
      document.documentElement.dataset['motion'] = 'reduce';
      await user.click(footer.getByRole('button', { name: 'Back to top' }));
      expect(scroll).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
      expect(screen.getByRole('link', { name: 'SyncLab home' })).toHaveFocus();
    } finally {
      delete document.documentElement.dataset['motion'];
      scroll.mockRestore();
    }
  });

  it('closes the mobile navigation sidebar when expanding to desktop width', async () => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    let isDesktop = false;
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(min-width: 1024px)' ? isDesktop : false,
      media: query,
      onchange: null,
      addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
        if (query === '(min-width: 1024px)') listeners.add(cb);
      },
      removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
        listeners.delete(cb);
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      const user = userEvent.setup();
      renderLanding(['/']);
      await screen.findByRole('heading', { level: 1 });

      await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
      expect(await screen.findByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();

      act(() => {
        isDesktop = true;
        const event = { matches: true, media: '(min-width: 1024px)' } as MediaQueryListEvent;
        for (const listener of listeners) listener(event);
      });

      expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).toBeNull();
      expect(document.body.hasAttribute('data-scroll-locked')).toBe(false);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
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
