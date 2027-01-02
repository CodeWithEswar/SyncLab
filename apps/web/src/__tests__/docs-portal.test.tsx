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

function renderDocs(path: string) {
  const router = createTestRouter(TEST_CONFIG, [path]);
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

describe('Docs Portal & Phase 00 Navigation Foundation', () => {
  it('renders clean Introduction page, toggles 3D diagram, navigates collapsible groups & passes axe-core', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const user = userEvent.setup();
    const { container } = renderDocs('/docs');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Introduction' }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Introduction | SyncLab Docs');
    expect(screen.queryByRole('contentinfo', { name: 'Application status' })).toBeNull();

    const sidebar = screen.getByRole('complementary', { name: 'Documentation sidebar' });
    // Getting started expanded by default; footer shows real coverage.
    expect(within(sidebar).getByRole('link', { name: 'Quickstart' })).toBeInTheDocument();
    expect(within(sidebar).getByText(/27 published · 12 categories/i)).toBeInTheDocument();

    // Interactive conceptual architecture diagram toggles states cleanly.
    const diagramGroup = screen.getByRole('group', { name: 'Synchronization topology state' });
    await user.click(within(diagramGroup).getByRole('button', { name: 'Offline' }));
    expect(
      screen.getByText(/Device A is disconnected\. Local writes commit/i, {
        selector: 'figcaption',
      }),
    ).toBeInTheDocument();
    await user.click(within(diagramGroup).getByRole('button', { name: 'Reconnecting' }));
    expect(
      screen.getByText(/Device A regains connectivity, retries pending operations/i, {
        selector: 'figcaption',
      }),
    ).toBeInTheDocument();

    // Expand Algorithm Academy -> Lamport logical clocks playground
    await user.click(within(sidebar).getByRole('button', { name: 'Algorithm Academy' }));
    await user.click(within(sidebar).getByRole('link', { name: 'Lamport logical clocks' }));
    // The first article navigation loads the shared renderer and its page modules.
    await vi.dynamicImportSettled();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Lamport logical clocks' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Local event (Device A)' }));
    await waitFor(() => expect(screen.getByText(/L_next = 0 \+ 1 = 1/)).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() =>
      expect(screen.getByText('(max(0, 2) + 1 = 3)', { exact: false })).toBeInTheDocument(),
    );

    // Expand Developer reference -> TypeScript SDK & React hooks
    await user.click(within(sidebar).getByRole('button', { name: 'Developer reference' }));
    await user.click(within(sidebar).getByRole('link', { name: 'TypeScript SDK' }));
    expect(await screen.findByText('createSyncClient')).toBeInTheDocument();
    await user.click(within(sidebar).getByRole('link', { name: 'React hooks' }));
    expect(await screen.findByText('useCollection')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
    vi.unstubAllGlobals();
  }, 25_000);

  it('renders reusable DocsPlannedPage with noindex meta and DocsNotFoundPage for unknown URLs', async () => {
    const user = userEvent.setup();
    renderDocs('/docs/architecture/system-overview');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'System overview' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/This documentation page is planned and will be published/i),
    ).toBeInTheDocument();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
    expect(screen.getByRole('link', { name: 'Back to Introduction' })).toBeInTheDocument();

    // Navigate to invalid route via test router
    await user.click(screen.getByRole('link', { name: 'Back to Introduction' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Introduction' }),
    ).toBeInTheDocument();

    renderDocs('/docs/invalid/does-not-exist');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Documentation page not found' }),
    ).toBeInTheDocument();
  }, 20_000);

  it('redirects legacy paths, searches CLI/SDK/glossary, and preserves content on sidebar collapse', async () => {
    const user = userEvent.setup();
    renderDocs('/docs/getting-started/quick-start');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Quickstart' }),
    ).toBeInTheDocument();

    const searchBtn = screen.getAllByRole('button', { name: 'Search documentation' })[0];
    if (searchBtn) await user.click(searchBtn);
    const searchInput = await screen.findByRole('combobox');
    await user.type(searchInput, 'createSyncClient');
    const options = await screen.findAllByRole('option', { name: /createSyncClient/i });
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Collapse documentation sidebar' }));
    expect(document.querySelector('.docs-shell')).toHaveAttribute('data-sidebar-collapsed', 'true');
    expect(screen.getByRole('heading', { level: 1, name: 'Quickstart' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Expand documentation sidebar' }));
    expect(document.querySelector('.docs-shell')).toHaveAttribute(
      'data-sidebar-collapsed',
      'false',
    );
  }, 20_000);

  it('redirects legacy workspace docs URL publicly to Introduction', async () => {
    renderDocs('/w/demo/p/main/docs');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Introduction' }),
    ).toBeInTheDocument();
  }, 15_000);

  it('renders verified Quickstart workflow with DocsSteps, tables, pagination, and passes axe-core', async () => {
    const { container } = renderDocs('/docs/getting-started/quickstart');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Quickstart' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Quickstart | SyncLab Docs');

    // Breadcrumb & key sections
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getByText('Getting started')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Prerequisites/i })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /Run your first synchronization workflow/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Troubleshooting/i })).toBeInTheDocument();

    // Verified Device Studio labels & real command (Shiki tokenizes across spans)
    await waitFor(() => {
      const codeEl = container.querySelector('[data-code-lang="bash"] code');
      expect(codeEl).toHaveTextContent('pnpm --filter @synclab/web dev');
    });
    expect(screen.getAllByText('Device Alpha').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Enable transport').length).toBeGreaterThan(0);

    // Responsive tables wrapped in uniquely labeled, keyboard-focusable scroll regions
    expect(
      screen.getByRole('region', { name: 'Quickstart verification results' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Quickstart troubleshooting' })).toBeInTheDocument();

    // Previous / Next pagination generated from registry
    const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
    expect(within(pagination).getByRole('link', { name: /Introduction/i })).toHaveAttribute(
      'href',
      '/docs',
    );
    expect(within(pagination).getByRole('link', { name: /Installation/i })).toHaveAttribute(
      'href',
      '/docs/getting-started/installation',
    );

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 20_000);

  it('renders verified Installation guide with env tables, tabs, unique landmarks, and passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = renderDocs('/docs/getting-started/installation');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Installation' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Installation | SyncLab Docs');

    expect(screen.getByRole('region', { name: 'Installation prerequisites' })).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Frontend environment variables' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Backend environment variables' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Installation troubleshooting' }),
    ).toBeInTheDocument();

    // Tabs switch between hosted & local Supabase setup
    await user.click(screen.getByRole('tab', { name: 'Local Supabase CLI' }));
    expect(screen.getByText(/SUPABASE_AUTH_GOOGLE_CLIENT_ID/)).toBeInTheDocument();

    // Pagination generated from registry
    const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
    expect(within(pagination).getByRole('link', { name: /Quickstart/i })).toHaveAttribute(
      'href',
      '/docs/getting-started/quickstart',
    );
    expect(within(pagination).getByRole('link', { name: /Project structure/i })).toHaveAttribute(
      'href',
      '/docs/getting-started/project-structure',
    );

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 20_000);

  it('renders verified Project structure guide reusing FileTree, CodeWorkspace, TerminalBlock & passes axe-core', async () => {
    const { container } = renderDocs('/docs/getting-started/project-structure');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Project structure' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Project structure | SyncLab Docs');

    expect(screen.getByRole('tree', { name: 'Project directory structure' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Root configuration files' })).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Workspace package responsibilities' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Contributor change directory guide' }),
    ).toBeInTheDocument();
    expect(screen.getByText('git ls-files apps packages')).toBeInTheDocument();

    const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
    expect(within(pagination).getByRole('link', { name: /Installation/i })).toHaveAttribute(
      'href',
      '/docs/getting-started/installation',
    );
    expect(
      within(pagination).getByRole('link', { name: /Your first simulation/i }),
    ).toHaveAttribute('href', '/docs/getting-started/first-simulation');

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 20_000);

  it('renders verified Your first simulation guide with steps, code, workspace, terminal, tree & passes axe-core', async () => {
    const { container } = renderDocs('/docs/getting-started/first-simulation');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your first simulation' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Your first simulation | SyncLab Docs');

    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getByText('Getting started')).toBeInTheDocument();
    expect(within(nav).getByText('Your first simulation')).toBeInTheDocument();

    // Steps & headings
    expect(
      screen.getByRole('heading', { level: 2, name: /Run the simulation/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /Simulation scenario/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Troubleshooting/i })).toBeInTheDocument();

    // Reused code, workspace, terminal, and file tree components
    await waitFor(() => {
      const codeEl = container.querySelector('[data-code-lang="typescript"] code');
      expect(codeEl).toHaveTextContent('srv.receipts.get(op.operationId)');
    });
    expect(screen.getByText('Simulation source excerpts')).toBeInTheDocument();
    expect(screen.getByText('pnpm --filter @synclab/web test')).toBeInTheDocument();
    expect(screen.getByRole('tree', { name: 'Project directory structure' })).toBeInTheDocument();

    // Unique table region landmarks
    expect(
      screen.getByRole('region', { name: 'Verified simulation capabilities' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Simulation scenario configuration' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Operation metadata fields' })).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Simulation verification outcomes' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Simulation sequence summary' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Simulation troubleshooting' })).toBeInTheDocument();

    // Pagination generated from registry (DEV mode includes planned Core Concepts page)
    const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
    expect(within(pagination).getByRole('link', { name: /Project structure/i })).toHaveAttribute(
      'href',
      '/docs/getting-started/project-structure',
    );
    expect(
      within(pagination).getByRole('link', { name: /Offline-first architecture/i }),
    ).toHaveAttribute('href', '/docs/concepts/offline-first');

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 20_000);

  it('renders verified Offline-first architecture guide with tabs, tables, expanded view, code, workspace, terminal, tree & passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = renderDocs('/docs/concepts/offline-first');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Offline-first architecture' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Offline-first architecture | SyncLab Docs');

    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getByText('Core concepts')).toBeInTheDocument();
    expect(within(nav).getByText('Offline-first architecture')).toBeInTheDocument();

    // Tabs switch cleanly between interaction models
    await user.click(screen.getByRole('tab', { name: 'Traditional (remote-dependent)' }));
    expect(screen.getByText(/Interface updates based on the response/i)).toBeInTheDocument();

    // Reused code, workspace, terminal, and file tree components
    await waitFor(() => {
      const codeEl = container.querySelector('[data-code-lang="typescript"] code');
      expect(codeEl).toHaveTextContent('PendingOperationRecord');
    });
    expect(screen.getByText('Verified architecture contracts')).toBeInTheDocument();
    expect(screen.getByText('pnpm --filter @synclab/core test')).toBeInTheDocument();
    expect(screen.getByRole('tree', { name: 'Project directory structure' })).toBeInTheDocument();

    // All 7 responsive tables expose unique landmarks & inherit icon-only expand control
    expect(
      screen.getByRole('region', {
        name: 'Traditional vs offline-first architecture comparison',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Local and remote state categories' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Outbox operation lifecycle states' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Conceptual two-device replica divergence' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Failure modes and recovery mechanisms' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Offline-first architectural trade-offs' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'SyncLab offline-first module responsibilities' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Expand table' })).toHaveLength(7);

    // Registry-driven pagination
    const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
    expect(
      within(pagination).getByRole('link', { name: /Your first simulation/i }),
    ).toHaveAttribute('href', '/docs/getting-started/first-simulation');
    expect(
      within(pagination).getByRole('link', { name: /Offline synchronization/i }),
    ).toHaveAttribute('href', '/docs/concepts/synchronization');

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 20_000);

  it('renders Core Concepts Batch 02 pages (02.02, 02.03, 02.04) with unique landmarks, expand buttons, pagination & zero axe violations', async () => {
    const pages = [
      {
        path: '/docs/concepts/synchronization',
        title: 'Offline synchronization',
        expandCount: 4,
        prevHref: '/docs/concepts/offline-first',
        nextHref: '/docs/concepts/local-persistence',
        command: 'pnpm --filter @synclab/core test',
      },
      {
        path: '/docs/concepts/local-persistence',
        title: 'Local persistence',
        expandCount: 4,
        prevHref: '/docs/concepts/synchronization',
        nextHref: '/docs/concepts/operation-lifecycle',
        command: 'pnpm --filter @synclab/sqlite-adapter test',
      },
      {
        path: '/docs/concepts/operation-lifecycle',
        title: 'Operation lifecycle',
        expandCount: 5,
        prevHref: '/docs/concepts/local-persistence',
        nextHref: '/docs/concepts/operation-queues',
        command: 'pnpm --filter @synclab/protocol test',
      },
    ] as const;

    for (const page of pages) {
      const { container, unmount } = renderDocs(page.path);
      expect(
        await screen.findByRole('heading', { level: 1, name: page.title }),
      ).toBeInTheDocument();
      expect(document.title).toBe(`${page.title} | SyncLab Docs`);
      expect(screen.getByText(page.command)).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Expand table' })).toHaveLength(
        page.expandCount,
      );

      const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
      const links = within(pagination).getAllByRole('link');
      expect(links.some((l) => l.getAttribute('href') === page.prevHref)).toBe(true);
      expect(links.some((l) => l.getAttribute('href') === page.nextHref)).toBe(true);

      const results = await axe.run(container, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(results.violations).toEqual([]);
      unmount();
    }
  }, 35_000);

  it('renders Core Concepts Batch 03 pages (02.05, 02.06, 02.07) with unique landmarks, expand buttons, pagination & zero axe violations', async () => {
    const pages = [
      {
        path: '/docs/concepts/operation-queues',
        title: 'Operation queues',
        expandCount: 5,
        prevHref: '/docs/concepts/operation-lifecycle',
        nextHref: '/docs/concepts/push-pull-synchronization',
        command: 'pnpm --filter @synclab/core test',
      },
      {
        path: '/docs/concepts/push-pull-synchronization',
        title: 'Push and pull synchronization',
        expandCount: 5,
        prevHref: '/docs/concepts/operation-queues',
        nextHref: '/docs/concepts/conflict-resolution',
        command: 'pnpm --filter @synclab/protocol test',
      },
      {
        path: '/docs/concepts/conflict-resolution',
        title: 'Conflict resolution',
        expandCount: 4,
        prevHref: '/docs/concepts/push-pull-synchronization',
        nextHref: '/docs/algorithms/idempotency',
        command: 'pnpm --filter @synclab/algorithms test',
      },
    ] as const;

    for (const page of pages) {
      const { container, unmount } = renderDocs(page.path);
      expect(
        await screen.findByRole('heading', { level: 1, name: page.title }),
      ).toBeInTheDocument();
      expect(document.title).toBe(`${page.title} | SyncLab Docs`);
      expect(screen.getByText(page.command)).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Expand table' })).toHaveLength(
        page.expandCount,
      );

      const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
      const links = within(pagination).getAllByRole('link');
      expect(links.some((l) => l.getAttribute('href') === page.prevHref)).toBe(true);
      expect(links.some((l) => l.getAttribute('href') === page.nextHref)).toBe(true);

      const results = await axe.run(container, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(results.violations).toEqual([]);
      unmount();
    }
  }, 40_000);

  it('renders Core Concepts Batch 04 pages (02.08, 02.09, 02.10) with unique landmarks, expand buttons, pagination & zero axe violations', async () => {
    const pages = [
      {
        path: '/docs/algorithms/idempotency',
        title: 'Idempotency',
        expandCount: 6,
        prevHref: '/docs/concepts/conflict-resolution',
        nextHref: '/docs/algorithms/convergence',
      },
      {
        path: '/docs/algorithms/convergence',
        title: 'Replica convergence',
        expandCount: 5,
        prevHref: '/docs/algorithms/idempotency',
        nextHref: '/docs/concepts/consistency-models',
      },
      {
        path: '/docs/concepts/consistency-models',
        title: 'Consistency models',
        expandCount: 5,
        prevHref: '/docs/algorithms/convergence',
        nextHref: '/docs/concepts/network-failures',
      },
    ] as const;

    for (const page of pages) {
      const { container, unmount } = renderDocs(page.path);
      expect(
        await screen.findByRole('heading', { level: 1, name: page.title }),
      ).toBeInTheDocument();
      expect(document.title).toBe(`${page.title} | SyncLab Docs`);
      expect(screen.getAllByRole('button', { name: 'Expand table' })).toHaveLength(
        page.expandCount,
      );

      const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
      const links = within(pagination).getAllByRole('link');
      expect(links.some((l) => l.getAttribute('href') === page.prevHref)).toBe(true);
      expect(links.some((l) => l.getAttribute('href') === page.nextHref)).toBe(true);

      const results = await axe.run(container, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(results.violations).toEqual([]);
      unmount();
    }
  }, 40_000);

  it('renders verified Network failures guide (02.11) with unique landmarks, expand buttons, pagination & passes axe-core', async () => {
    const { container } = renderDocs('/docs/concepts/network-failures');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Network failures' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Network failures | SyncLab Docs');
    expect(screen.getByText('pnpm --filter @synclab/core test')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Expand table' })).toHaveLength(7);

    const pagination = screen.getByRole('navigation', { name: 'Article pagination' });
    const links = within(pagination).getAllByRole('link');
    expect(links.some((l) => l.getAttribute('href') === '/docs/concepts/consistency-models')).toBe(
      true,
    );
    expect(links.some((l) => l.getAttribute('href') === '/docs/architecture/system-overview')).toBe(
      true,
    );

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 20_000);
});
