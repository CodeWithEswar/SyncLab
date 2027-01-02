import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

beforeAll(() => {
  // jsdom does not implement SVG text measurement for React Flow edge labels.
  if (!('getBBox' in SVGElement.prototype)) {
    Object.defineProperty(SVGElement.prototype, 'getBBox', {
      configurable: true,
      value: () => new DOMRect(0, 0, 60, 14),
    });
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof ResizeObserver;
  }
});

function renderAt(route: string) {
  const router = createTestRouter(TEST_CONFIG, [route]);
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

describe('SDK Explorer — Interactive Developer Learning Platform', () => {
  it('renders developer intro, comparison toggle, readiness link, and passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const { container } = renderAt('/sdk');

    expect(
      await screen.findByRole(
        'heading',
        { name: /Build applications that work beyond the network\./i },
        { timeout: 8000 },
      ),
    ).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /release readiness report/i })).toHaveAttribute(
      'href',
      '/sdk/readiness',
    );
    expect(screen.getByRole('link', { name: /Guided tour/i })).toHaveAttribute(
      'href',
      '/sdk/presentation',
    );

    expect(screen.getByText('Request blocked')).toBeInTheDocument();
    expect(screen.getByText('Saved locally')).toBeInTheDocument();

    // Unique SVG titles/descriptions render for both isometric scenes.
    expect(
      screen.getByRole('img', { name: /Server-dependent application diagram/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /Offline-first SyncLab SDK architecture diagram/i }),
    ).toBeInTheDocument();

    // Switching to Online shows round-trip & synced state.
    await user.click(screen.getByRole('button', { name: 'Online' }));
    expect(screen.getByText('Round-trip ok')).toBeInTheDocument();
    expect(screen.getByText('Synced')).toBeInTheDocument();

    // Reconnected keeps server-dependent write unrecovered until explicit retry.
    await user.click(screen.getByRole('button', { name: 'Reconnected' }));
    expect(screen.getByText('Synced & verified')).toBeInTheDocument();
    expect(screen.getByText('Needs retry')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry write' }));
    expect(screen.getByText('Round-trip ok')).toBeInTheDocument();

    // Replay control works cleanly.
    await user.click(screen.getByRole('button', { name: 'Replay animation' }));

    // Shared Network Playground canvas renders inside SDK architecture.
    expect(await screen.findByRole('region', { name: 'SDK architecture canvas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pan (H)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select (V)' })).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 20_000);

  it('runs the 8-step interactive tutorial against real @synclab/sdk', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const { container } = renderAt('/sdk/quick-start');

    expect(
      await screen.findByRole('heading', { name: 'Interactive playground' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 8')).toBeInTheDocument();
    expect(screen.queryByText('Memory sandbox · mock receipts')).not.toBeInTheDocument();

    // Sandbox info popover opens on click and closes on Escape.
    const infoBtn = screen.getByRole('button', { name: 'Sandbox information' });
    await user.click(infoBtn);
    expect(await screen.findByText('Browser sandbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Browser sandbox')).not.toBeInTheDocument();

    // Icon-only copy & reset controls have no visible text labels.
    expect(screen.getByRole('button', { name: 'Copy code' })).toHaveTextContent('');
    expect(screen.getByRole('button', { name: 'Reset playground' })).toHaveTextContent('');

    const actions = [
      'Initialize client',
      'Start client',
      'Create task',
      'Query tasks',
      'Go offline & edit',
      'Inspect outbox',
      'Resume & sync',
      'Dispose client',
    ];
    for (const [i, label] of actions.entries()) {
      await user.click(screen.getByRole('button', { name: label }));
      if (i < actions.length - 1) {
        await user.click(await screen.findByRole('button', { name: 'Next step' }));
      }
    }

    expect(await screen.findByRole('button', { name: 'Tutorial complete' })).toBeDisabled();

    // Back preserves recorded output for previously completed steps.
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Step 7 of 8')).toBeInTheDocument();
    expect(screen.getByText(/"acknowledgedCount": 2/)).toBeInTheDocument();

    // Reset disposes and returns to Step 1 ready state.
    await user.click(screen.getByRole('button', { name: 'Reset playground' }));
    expect(screen.getByText('Step 1 of 8')).toBeInTheDocument();
    expect(screen.getByText('Run this step to inspect SDK output.')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 25_000);

  it('runs lifecycle playground, 2-replica sync, conflicts, crash recovery, API/errors & guided tour', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();

    // Lifecycle playground
    const pg = renderAt('/sdk/playground');
    await screen.findByRole('heading', { name: 'Lifecycle playground' }, { timeout: 8000 });
    expect(screen.getByRole('region', { name: 'Client lifecycle state machine diagram' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pan canvas (H)' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Select / drag nodes (V)' }));
    expect(screen.getByRole('button', { name: 'Select / drag nodes (V)' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Pan canvas (H)' }));
    expect(screen.getByRole('button', { name: 'Zoom in (+)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoom out (−)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fit all (Shift+1)' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Layout direction' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Table' }));
    expect(screen.getByRole('heading', { name: 'Lifecycle state reference' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Diagram' }));
    await user.click(screen.getByRole('button', { name: 'Initialize' }));
    await waitFor(() => expect(screen.getByText('Current: ready')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Start / Resume' }));
    await waitFor(() => expect(screen.getByText('Current: running')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Create record' }));
    await waitFor(() =>
      expect(screen.getByText('Created local record + outbox entry.')).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'Sync records' }));
    await waitFor(() => expect(screen.getByText('Sync cycle completed.')).toBeInTheDocument());
    await user.click(await screen.findByRole('button', { name: /Inspect lifecycle state running/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    pg.unmount();

    // Two-replica offline sync
    const sync = renderAt('/sdk/offline-sync');
    await user.click(
      await screen.findByRole('button', { name: 'Initialize replicas' }, { timeout: 8000 }),
    );
    expect(
      screen.getByRole('img', { name: /Two-device offline synchronization topology/i }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Go offline' }));
    await user.click(screen.getByRole('button', { name: 'Create record' }));
    await user.click(screen.getByRole('button', { name: 'Reconnect' }));
    await user.click(screen.getByRole('button', { name: 'Push' }));
    await user.click(screen.getByRole('button', { name: 'Pull changes' }));
    expect(await screen.findByText(/Device B pulled 1 change/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Inspect shared mock hub' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    sync.unmount();

    // Conflict resolution — full real 8-step CAS conflict, 3-way diff, resolution, push/pull & SHA-256 convergence
    const cf = renderAt('/sdk/conflicts');
    await user.click(
      await screen.findByRole('button', { name: 'Initialize replicas' }, { timeout: 8000 }),
    );
    expect(
      screen.getByRole('group', { name: /Conflict branching and merge lifecycle diagram/i }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Sync base record' }));
    await user.click(await screen.findByRole('button', { name: 'Commit local edits' }));
    await user.click(await screen.findByRole('button', { name: 'Submit competing pushes' }));
    expect(await screen.findByText(/overlapping path\(s\)/i)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Apply resolution' }));
    await user.click(await screen.findByRole('button', { name: 'Push resolution' }));
    await user.click(await screen.findByRole('button', { name: 'Pull on Device B' }));
    await user.click(await screen.findByRole('button', { name: 'Verify convergence' }));
    expect(
      await screen.findByText(/Converged — both replicas produce identical SHA-256/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Execution console/i }));
    expect(screen.getByRole('log', { name: 'Conflict execution events' })).toBeInTheDocument();
    const cfAxe = await axe.run(cf.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(cfAxe.violations).toEqual([]);
    cf.unmount();

    // Crash recovery
    const rec = renderAt('/sdk/recovery');
    await user.click(
      await screen.findByRole('button', { name: 'Create order & arm fault' }, { timeout: 8000 }),
    );
    await user.click(await screen.findByRole('button', { name: 'Push & drop response' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(/outcome_unknown/),
    );
    await user.click(screen.getByRole('button', { name: 'Recover via receipt lookup' }));
    expect(await screen.findByText('1 authoritative effect · 0 duplicates')).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: /Crash recovery client to server topology/i }),
    ).toBeInTheDocument();
    const recAxe = await axe.run(rec.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(recAxe.violations).toEqual([]);
    rec.unmount();

    // Error Reference filter
    const err = renderAt('/sdk/errors');
    expect(
      await screen.findByRole('button', { name: 'OUTCOME_UNKNOWN' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unknown outcome' }));
    expect(screen.getByRole('textbox', { name: 'Find an error' })).toHaveValue('OUTCOME_UNKNOWN');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('textbox', { name: 'Find an error' })).toHaveValue('');
    err.unmount();

    // Presentation Tour
    const tour = renderAt('/sdk/presentation');
    expect(
      await screen.findByRole('heading', { name: '01 · What is SyncLab SDK?' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Presenter notes' }));
    expect(screen.getByText(/Presenter notes \(audience-hidden\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('heading', { name: '02 · The Connectivity Problem' }),
    ).toBeInTheDocument();
    tour.unmount();

    // New deep guides: Protocol stepper, Config, Security, Testing, Troubleshooting, Benchmarks
    const proto = renderAt('/sdk/protocol');
    expect(
      await screen.findByRole('heading', { name: '12-stage synchronization pipeline' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByRole('heading', { name: /02\. Atomic record \+ outbox commit/ }),
    ).toBeInTheDocument();
    proto.unmount();

    const cfg = renderAt('/sdk/configuration');
    expect(await screen.findByRole('heading', { name: 'SyncClientConfig options' })).toBeInTheDocument();
    cfg.unmount();

    const sec = renderAt('/sdk/security');
    expect(await screen.findByText(/Local storage is unencrypted/)).toBeInTheDocument();
    sec.unmount();

    const tst = renderAt('/sdk/testing');
    expect(await screen.findByRole('heading', { name: 'Adapter conformance harness' })).toBeInTheDocument();
    tst.unmount();

    const trb = renderAt('/sdk/troubleshooting');
    expect(await screen.findByRole('heading', { name: 'Known limitations' })).toBeInTheDocument();
    trb.unmount();

    const why = renderAt('/sdk/why-synclab');
    expect(
      await screen.findByRole('heading', { name: /Built for a world that isn't always connected/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Write locally. Synchronize reliably. Recover predictably.')).toBeInTheDocument();
    expect(screen.getByText(/Manual in SDK/i)).toBeInTheDocument();
    const whyAxe = await axe.run(why.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(whyAxe.violations).toEqual([]);
    why.unmount();

    const inst = renderAt('/sdk/installation');
    expect(await screen.findByRole('heading', { name: 'Requirements' })).toBeInTheDocument();
    expect(screen.queryByText('Not published yet')).not.toBeInTheDocument();
    expect(screen.queryByText('Future registry reference')).not.toBeInTheDocument();
    const availabilityBtn = screen.getByRole('button', {
      name: /Package not published — details/i,
    });
    await user.click(availabilityBtn);
    expect(await screen.findByText('Package not published')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Repository installation' })).toHaveAttribute(
      'href',
      '#repository',
    );
    expect(
      screen.getByRole('link', { name: 'repository installation instructions' }),
    ).toHaveAttribute('href', '#repository');
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Package not published')).not.toBeInTheDocument();
    await user.unhover(availabilityBtn);
    await user.hover(availabilityBtn);
    expect(await screen.findByText('Package not published')).toBeInTheDocument();
    await user.unhover(availabilityBtn);
    await user.click(screen.getByRole('tab', { name: 'npm' }));
    expect(
      screen.getByText(
        (_, el) => el?.tagName === 'CODE' && el.textContent === 'npm install @synclab/sdk',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy npm command' })).toHaveTextContent('');
    const instAxe = await axe.run(inst.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(instAxe.violations).toEqual([]);
    inst.unmount();

    const cnc = renderAt('/sdk/concepts');
    expect(
      await screen.findByRole('heading', { name: 'Offline-first architecture' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Summary' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Concept explorer' })).toBeInTheDocument();
    expect(screen.getByText('1 / 10')).toBeInTheDocument();
    expect(screen.queryByText('1. Plain language')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Example' }));
    expect(screen.getByRole('button', { name: 'Copy example code' })).toHaveTextContent('');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('2 / 10')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Eventual consistency' })).toBeInTheDocument();
    // Selected learning level is preserved across concept switches.
    expect(screen.getByRole('tab', { name: 'Example' })).toHaveAttribute('data-state', 'active');
    const scopeBtn = screen.getByRole('button', {
      name: /Eventual consistency implementation scope/i,
    });
    await user.click(scopeBtn);
    expect(
      await screen.findByText(/Flat SHA-256 collection manifests are supported/i),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('tab', { name: 'Internals' }));
    expect(screen.getByText(/domain-separated SHA-256 digest over up to 10,000/)).toBeInTheDocument();
    const cncAxe = await axe.run(cnc.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(cncAxe.violations).toEqual([]);
    cnc.unmount();

    const bmk = renderAt('/sdk/benchmarks');
    expect(await screen.findByText(/SQLite write latency profile/)).toBeInTheDocument();
    bmk.unmount();

    const cmds = renderAt('/sdk/commands');
    expect(await screen.findByRole('heading', { name: 'Command reference' })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Search commands' }), 'verify-sdk-consumer');
    expect(screen.getByText('Verify packed consumer installation')).toBeInTheDocument();
    cmds.unmount();

    const cli = renderAt('/sdk/cli');
    expect(await screen.findByRole('heading', { name: 'Implemented commands (11)' })).toBeInTheDocument();
    cli.unmount();

    vi.unstubAllGlobals();
  }, 60_000);

  it('renders source-driven Client API reference with category filter and passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const api = renderAt('/sdk/api');
    expect(await screen.findByRole('heading', { name: 'createSyncClient()' }, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'API category' })).toBeInTheDocument();
    const apiAxe = await axe.run(api.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(apiAxe.violations).toEqual([]);
    api.unmount();
    vi.unstubAllGlobals();
  }, 20_000);

  it('renders SDK inspector as pop-up Dialog on desktop and bottom Sheet drawer on mobile', async () => {
    const user = userEvent.setup();
    const originalMatchMedia = window.matchMedia;
    const setDesktop = (isDesktop: boolean) => {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query === '(min-width: 640px)' ? isDesktop : query.includes('dark'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }));
    };

    try {
      // Desktop: centered Dialog pop-up card
      setDesktop(true);
      const desktopView = renderAt('/sdk/playground');
      await screen.findByRole('heading', { name: 'Lifecycle playground' }, { timeout: 8000 });
      await user.click(await screen.findByRole('button', { name: /Inspect lifecycle state created/i }));
      const desktopDialog = await screen.findByRole('dialog');
      expect(desktopDialog).toHaveClass('ui-modal');
      expect(desktopDialog).not.toHaveAttribute('data-edge', 'bottom');
      await user.keyboard('{Escape}');
      desktopView.unmount();

      // Mobile: bottom Sheet drawer
      setDesktop(false);
      const mobileView = renderAt('/sdk/playground');
      await screen.findByRole('heading', { name: 'Lifecycle playground' }, { timeout: 8000 });
      await user.click(await screen.findByRole('button', { name: /Inspect lifecycle state created/i }));
      const mobileDrawer = await screen.findByRole('dialog');
      expect(mobileDrawer).toHaveClass('ui-drawer');
      expect(mobileDrawer).toHaveAttribute('data-edge', 'bottom');
      await user.keyboard('{Escape}');
      mobileView.unmount();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  }, 20_000);
});
