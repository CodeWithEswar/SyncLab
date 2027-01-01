import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { loadWebConfig } from '../env';

const mockGetAccessToken = vi.fn().mockResolvedValue('mock-token-123456');
const mockAuthState = {
  identity: {
    userId: '00000000-0000-4000-8000-0000000001a1',
    displayName: 'Alice Owner',
    email: 'alice@example.test',
    avatarUrl: null,
    provider: 'google',
  },
  accessMode: 'authenticated' as const,
  getAccessToken: mockGetAccessToken,
};

vi.mock('../features/auth/providers/AuthProvider', () => ({
  useAuth: () => mockAuthState,
}));

import ProjectDetailPage from '../features/projects/ProjectDetailPage';
import { ProjectStudioHost } from '../features/projects/ProjectStudioHost';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

const WORKSPACE_ID = '2dd1f7f9-f9d0-43c4-8d5f-47f2a7812732';
const PROJECT_ID = 'ea679835-6fd0-49e0-8ee6-31841fc8ed0a';

const BASE_WORKSPACE = {
  id: WORKSPACE_ID,
  name: 'SyncLab Test',
  slug: 'synclab-test',
  description: null,
  type: 'team' as const,
  status: 'active' as const,
  avatarConfig: null,
  role: 'owner' as 'owner' | 'editor',
  memberCount: 2,
  projectCount: 1,
  createdAt: '2026-12-30T00:00:00.000Z',
  updatedAt: '2026-12-31T00:00:00.000Z',
};

const BASE_PROJECT = {
  id: PROJECT_ID,
  workspaceId: WORKSPACE_ID,
  name: 'Offline Replica',
  slug: 'abcd-test',
  description: null,
  status: 'active' as const,
  createdAt: '2026-12-31T00:00:00.000Z',
  updatedAt: '2026-12-31T05:00:00.000Z',
};

const BASE_SUMMARY = {
  projectId: PROJECT_ID,
  workspaceId: WORKSPACE_ID,
  generatedAt: '2026-12-31T06:00:00.000Z',
  resources: {
    collections: 3,
    records: 42,
    devices: 2,
    activeDevices: 1,
    scenarios: 1,
    simulationRuns: 4,
    failedSimulationRuns: 0,
    consistencyRuns: 2,
    crdtStates: 5,
    topologyLayouts: 1,
    networkPolicies: 2,
    benchmarks: 1,
  },
  sync: {
    totalOperations: 12,
    pendingOperations: 2,
    appliedOperations: 9,
    conflictedOperations: 1,
    rejectedOperations: 0,
    checkpoints: 2,
    lastSuccessfulSyncAt: '2026-12-31T05:55:00.000Z',
    openConflicts: 1,
    totalConflicts: 3,
  },
  auditPermission: true,
  recentActivityStatus: 'ok' as 'ok' | 'restricted' | 'unavailable',
  recentActivity: [
    {
      id: 'evt-1',
      workspaceId: WORKSPACE_ID,
      actorId: '00000000-0000-4000-8000-0000000001a1',
      action: 'project.updated',
      resourceType: 'project',
      resourceId: PROJECT_ID,
      outcome: 'success' as const,
      metadata: { name: 'Offline Replica', slug: 'abcd-test' },
      requestId: 'req-1',
      createdAt: '2026-12-31T05:50:00.000Z',
    },
  ],
};

function renderOverview() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <QueryClientProvider client={queryClient}>
              <MemoryRouter initialEntries={['/w/synclab-test/p/abcd-test']}>
                <main>
                  <Routes>
                    <Route
                      element={
                        <Outlet
                          context={{ config: testConfig, openCreateWorkspaceDialog: vi.fn() }}
                        />
                      }
                    >
                      <Route
                        path="/w/:workspaceSlug/p/:projectSlug"
                        element={<ProjectDetailPage mode="overview" />}
                      />
                    </Route>
                  </Routes>
                </main>
              </MemoryRouter>
            </QueryClientProvider>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>,
  );
}

describe('ProjectDetailPage overview redesign', () => {
  const writeTextMock = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    writeTextMock.mockClear();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('removes stale Planned module strings, shows real cloud metrics, attention alert, activity, copies full UUIDs, and passes axe', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/v1/workspaces/synclab-test')) {
          return new Response(JSON.stringify({ workspace: BASE_WORKSPACE }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/projects/abcd-test`)) {
          return new Response(JSON.stringify({ project: BASE_PROJECT }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/projects/${PROJECT_ID}/summary`)) {
          return new Response(JSON.stringify({ summary: BASE_SUMMARY }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/members`)) {
          return new Response(
            JSON.stringify({
              members: [
                {
                  workspaceId: WORKSPACE_ID,
                  userId: '00000000-0000-4000-8000-0000000001a1',
                  role: 'owner',
                  status: 'active',
                  displayName: 'Alice Owner',
                  avatarUrl: null,
                  joinedAt: '2026-12-30T00:00:00.000Z',
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    const { container } = renderOverview();

    await waitFor(() => {
      expect(screen.getByText('Synchronization overview')).toBeInTheDocument();
      expect(screen.getByText('12')).toBeInTheDocument();
    });

    // Stale development phase placeholders must not appear
    expect(screen.queryByText(/Planned engineering modules/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Planned \(Phase/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/future phase/i)).not.toBeInTheDocument();

    // Real attention alert rendered for open conflicts & conflicted ops
    expect(screen.getByText('Attention required')).toBeInTheDocument();
    expect(screen.getByText(/1 open conflict/i)).toBeInTheDocument();

    // Honest studio scope distinctions
    expect(screen.getByText('Cloud + Local')).toBeInTheDocument();
    expect(screen.getAllByText('Local lab').length).toBeGreaterThanOrEqual(2);

    // Recent activity resolved actor
    expect(screen.getByText('Alice Owner')).toBeInTheDocument();

    // Copy full Project ID UUID
    const copySpy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    await user.click(screen.getByRole('button', { name: 'Copy Project ID' }));
    expect(copySpy).toHaveBeenCalledWith(PROJECT_ID);

    // Zero WCAG axe violations
    const axeResult = await axe.run(container);
    expect(axeResult.violations).toEqual([]);
  });

  it('shows unavailable dashes instead of fake zeros when summary fails and hides attention alert when clean', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/v1/workspaces/synclab-test')) {
          return new Response(JSON.stringify({ workspace: BASE_WORKSPACE }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/projects/abcd-test`)) {
          return new Response(JSON.stringify({ project: BASE_PROJECT }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/projects/${PROJECT_ID}/summary`)) {
          return new Response(JSON.stringify({ error: { code: 'DATABASE_UNAVAILABLE' } }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/members`)) {
          return new Response(JSON.stringify({ members: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    renderOverview();

    await waitFor(() => {
      expect(
        screen.getByText('Recent project activity is currently unavailable.'),
      ).toBeInTheDocument();
    });

    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText('Attention required')).not.toBeInTheDocument();
  });

  it('shows restricted activity notice for editor role without exposing audit events', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/v1/workspaces/synclab-test')) {
          return new Response(
            JSON.stringify({ workspace: { ...BASE_WORKSPACE, role: 'editor' } }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          );
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/projects/abcd-test`)) {
          return new Response(JSON.stringify({ project: BASE_PROJECT }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/projects/${PROJECT_ID}/summary`)) {
          return new Response(
            JSON.stringify({
              summary: {
                ...BASE_SUMMARY,
                sync: {
                  ...BASE_SUMMARY.sync,
                  openConflicts: 0,
                  conflictedOperations: 0,
                  rejectedOperations: 0,
                },
                auditPermission: false,
                recentActivityStatus: 'restricted',
                recentActivity: [],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/members`)) {
          return new Response(JSON.stringify({ members: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    renderOverview();

    await waitFor(() => {
      expect(
        screen.getByText('Project audit history requires Owner or Admin access.'),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText('Attention required')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View all' })).not.toBeInTheDocument();
  });

  it('hosts project-scoped studio pages inside ProjectDetailsShell with an active contextual tab', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/v1/workspaces/synclab-test')) {
          return new Response(JSON.stringify({ workspace: BASE_WORKSPACE }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith(`/v1/workspaces/${WORKSPACE_ID}/projects/abcd-test`)) {
          return new Response(JSON.stringify({ project: BASE_PROJECT }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { container } = render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <QueryClientProvider client={queryClient}>
                <MemoryRouter initialEntries={['/w/synclab-test/p/abcd-test/convergence']}>
                  <main>
                    <Routes>
                      <Route
                        element={
                          <Outlet
                            context={{ config: testConfig, openCreateWorkspaceDialog: vi.fn() }}
                          />
                        }
                      >
                        <Route
                          path="/w/:workspaceSlug/p/:projectSlug/convergence"
                          element={
                            <ProjectStudioHost title="Convergence" tab="convergence">
                              <div>
                                <div data-slot="page-header">Duplicate studio heading</div>
                                <div>Studio canvas content</div>
                              </div>
                            </ProjectStudioHost>
                          }
                        />
                      </Route>
                    </Routes>
                  </main>
                </MemoryRouter>
              </QueryClientProvider>
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Studio canvas content')).toBeInTheDocument();
    });

    // Renders inside the workspace + project shell with active built-in tab (no duplicate tab)
    expect(screen.getByText('SyncLab Test')).toBeInTheDocument();
    expect(screen.getByText('Offline Replica')).toBeInTheDocument();
    const activeTabs = screen.getAllByRole('link', { name: 'Convergence' });
    expect(activeTabs).toHaveLength(1);
    expect(activeTabs[0]).toHaveAttribute('aria-current', 'page');

    // Keeps Settings as the last project tab and suppresses duplicate PageHeader slot
    const projNav = screen.getByRole('navigation', { name: 'Project navigation' });
    const navLinks = Array.from(projNav.querySelectorAll('a'));
    expect(navLinks[navLinks.length - 1]?.textContent).toBe('Benchmarks');
    expect(projNav.querySelector('button')?.textContent?.trim()).toBe('Settings');
    expect(container.querySelector('[data-slot="page-header"]')).toBeInTheDocument();
    expect(container.querySelector('[class*="data-slot=page-header"]')).toBeTruthy();

    const axeResult = await axe.run(container);
    expect(axeResult.violations).toEqual([]);
  });
});
