import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { loadWebConfig } from '../env';

const mockGetAccessToken = vi.fn().mockResolvedValue('mock-token-123456');
const mockAuthState = {
  identity: {
    userId: 'user-owner',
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

import InvitationsPage from '../features/invitations/InvitationsPage';
import MembersPage from '../features/members/MembersPage';
import ProjectsPage from '../features/projects/ProjectsPage';
import WorkspaceActivityPage from '../features/workspaces/WorkspaceActivityPage';
import WorkspaceOverviewPage from '../features/workspaces/WorkspaceOverviewPage';
import {
  formatAuditAction,
  resolveEventActor,
} from '../features/workspaces/WorkspaceActivityTimeline';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

const WS = {
  id: 'ws-1',
  name: 'SyncLab Test',
  slug: 'synclab-test',
  description: null,
  type: 'team' as const,
  status: 'active' as const,
  role: 'owner' as const,
  memberCount: 2,
  projectCount: 0,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-30T10:00:00.000Z',
};

const MEMBERS = [
  {
    workspaceId: 'ws-1',
    userId: 'user-owner',
    role: 'owner' as const,
    status: 'active' as const,
    displayName: 'Alice Owner',
    avatarUrl: null,
    joinedAt: '2026-12-20T10:00:00.000Z',
  },
  {
    workspaceId: 'ws-1',
    userId: 'user-bob',
    role: 'editor' as const,
    status: 'active' as const,
    displayName: 'Bob Engineer',
    avatarUrl: null,
    joinedAt: '2026-12-22T10:00:00.000Z',
  },
];

const PROJECTS = [
  {
    id: 'proj-1',
    workspaceId: 'ws-1',
    name: 'CRDT Engine',
    slug: 'crdt-engine',
    description: 'State convergence benchmarks',
    status: 'active' as const,
    createdAt: '2026-12-21T10:00:00.000Z',
    updatedAt: '2026-12-30T09:00:00.000Z',
  },
  {
    id: 'proj-2',
    workspaceId: 'ws-1',
    name: 'Legacy Sync',
    slug: 'legacy-sync',
    description: null,
    status: 'archived' as const,
    createdAt: '2026-12-19T10:00:00.000Z',
    updatedAt: '2026-12-25T09:00:00.000Z',
  },
];

const EVENTS = [
  {
    id: 'ev-1',
    workspaceId: 'ws-1',
    actorId: 'user-owner',
    action: 'project.created',
    resourceType: 'project',
    resourceId: 'proj-1-uuid',
    outcome: 'success' as const,
    requestId: 'req-1',
    createdAt: '2026-12-30T19:00:00.000Z',
  },
  {
    id: 'ev-2',
    workspaceId: 'ws-1',
    actorId: null,
    action: 'workspace.created',
    resourceType: 'workspace',
    resourceId: 'ws-1-uuid',
    outcome: 'success' as const,
    requestId: 'req-2',
    createdAt: '2026-12-20T10:00:00.000Z',
  },
  {
    id: 'ev-3',
    workspaceId: 'ws-1',
    actorId: 'deleted-user',
    action: 'unknown.event',
    resourceType: 'workspace',
    resourceId: null,
    outcome: 'denied' as const,
    requestId: 'req-3',
    createdAt: '2026-12-25T10:00:00.000Z',
  },
];

function stubWorkspaceApi(overrides?: { projects?: typeof PROJECTS }) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/projects')) {
        return new Response(JSON.stringify({ projects: overrides?.projects ?? PROJECTS }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/members')) {
        return new Response(JSON.stringify({ members: MEMBERS }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/invitations')) {
        return new Response(
          JSON.stringify({
            invitations: [
              {
                id: 'inv-1',
                workspaceId: 'ws-1',
                emailNormalized: 'carol@example.test',
                role: 'editor',
                status: 'pending',
                expiresAt: '2027-01-05T10:00:00.000Z',
                createdAt: '2026-12-29T10:00:00.000Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/audit-events')) {
        return new Response(JSON.stringify({ events: EVENTS, nextCursor: null, hasMore: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/workspaces/synclab-test')) {
        return new Response(
          JSON.stringify({
            workspace: { ...WS, projectCount: (overrides?.projects ?? PROJECTS).length },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
}

function renderRoute(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <QueryClientProvider client={queryClient}>
              <MemoryRouter initialEntries={[initialPath]}>
                <Routes>
                  <Route
                    element={
                      <Outlet
                        context={{ config: testConfig, openCreateWorkspaceDialog: vi.fn() }}
                      />
                    }
                  >
                    <Route path="/w/:workspaceSlug" element={<WorkspaceOverviewPage />} />
                    <Route path="/w/:workspaceSlug/projects" element={<ProjectsPage />} />
                    <Route path="/w/:workspaceSlug/members" element={<MembersPage />} />
                    <Route path="/w/:workspaceSlug/invitations" element={<InvitationsPage />} />
                    <Route path="/w/:workspaceSlug/activity" element={<WorkspaceActivityPage />} />
                  </Route>
                </Routes>
              </MemoryRouter>
            </QueryClientProvider>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>,
  );
}

describe('Workspace details unified management system', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves known, system, and unavailable audit actors safely', () => {
    const map = new Map(MEMBERS.map((m) => [m.userId, m]));
    expect(resolveEventActor('user-owner', map).displayName).toBe('Alice Owner');
    expect(resolveEventActor(null, map)).toMatchObject({ displayName: 'System', isSystem: true });
    expect(resolveEventActor('ghost-id', map).displayName).toBe('Unavailable user');
    expect(formatAuditAction('project.created').verb).toBe('created the project');
    expect(formatAuditAction('custom.action').verb).toBe('performed custom action');
  });

  it('renders compact Overview with underline link nav, zero filler text, and recent activity timeline', async () => {
    stubWorkspaceApi({ projects: [] });
    const { container } = renderRoute('/w/synclab-test');

    expect(await screen.findByRole('heading', { name: 'SyncLab Test' })).toBeInTheDocument();
    expect(screen.queryByText('No workspace description provided.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Enforced server-side/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Manage projects' })).not.toBeInTheDocument();

    // Route-based underline navigation uses real <a> links with aria-current="page"
    const nav = screen.getByRole('navigation', { name: 'Workspace navigation' });
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
    expect(await screen.findByText('Alice Owner')).toBeInTheDocument();
    expect(screen.getByText('System')).toBeInTheDocument();
    expect(screen.getByText('Unavailable user')).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it('renders Projects, Members, Invitations, and Activity with independent view preferences and search', async () => {
    const user = userEvent.setup();
    stubWorkspaceApi();

    // Projects
    const pView = renderRoute('/w/synclab-test/projects');
    expect(await screen.findByText('CRDT Engine')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Search projects...'), 'CRDT');
    expect(screen.queryByText('Legacy Sync')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'List view' }));
    expect(window.localStorage.getItem('synclab-projects-view')).toBe('list');
    pView.unmount();

    // Members defaults to list independently of Projects
    const mView = renderRoute('/w/synclab-test/members');
    expect(await screen.findByText('Bob Engineer')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Grid view' }));
    expect(window.localStorage.getItem('synclab-members-view')).toBe('grid');
    expect(window.localStorage.getItem('synclab-projects-view')).toBe('list');
    mView.unmount();

    // Invitations
    const iView = renderRoute('/w/synclab-test/invitations');
    expect(await screen.findByText('carol@example.test')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New invitation' })).toBeInTheDocument();
    iView.unmount();

    // Activity
    renderRoute('/w/synclab-test/activity');
    expect(await screen.findByText('created the project')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Search actor, action, or resource...'), 'System');
    expect(screen.getByText('created this workspace')).toBeInTheDocument();
    expect(screen.queryByText('created the project')).not.toBeInTheDocument();
  });
});
