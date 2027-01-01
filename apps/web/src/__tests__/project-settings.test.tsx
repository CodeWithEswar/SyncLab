import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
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

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

const WORKSPACE_ID = '2dd1f7f9-f9d0-43c4-8d5f-47f2a7812732';
const PROJECT_ID = 'ea679835-6fd0-49e0-8ee6-31841fc8ed0a';

const makeWorkspace = (role: 'owner' | 'editor' | 'viewer' = 'owner') => ({
  id: WORKSPACE_ID,
  name: 'SyncLab Test',
  slug: 'synclab-test',
  description: null,
  type: 'team' as const,
  status: 'active' as const,
  avatarConfig: null,
  role,
  memberCount: 2,
  projectCount: 1,
  createdAt: '2026-12-30T00:00:00.000Z',
  updatedAt: '2026-12-31T00:00:00.000Z',
});

const BASE_PROJECT = {
  id: PROJECT_ID,
  workspaceId: WORKSPACE_ID,
  name: 'Offline Replica',
  slug: 'abcd-test',
  description: 'Initial description',
  status: 'active' as const,
  createdAt: '2026-12-31T00:00:00.000Z',
  updatedAt: '2026-12-31T05:00:00.000Z',
};

function stubApi(role: 'owner' | 'editor' | 'viewer' = 'owner') {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/v1/workspaces/synclab-test')) {
      return new Response(JSON.stringify({ workspace: makeWorkspace(role) }), {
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
      return new Response(
        JSON.stringify({
          summary: {
            projectId: PROJECT_ID,
            workspaceId: WORKSPACE_ID,
            generatedAt: '2026-12-31T06:00:00.000Z',
            resources: {
              collections: 1,
              records: 2,
              devices: 1,
              activeDevices: 1,
              scenarios: 0,
              simulationRuns: 0,
              failedSimulationRuns: 0,
              consistencyRuns: 0,
              crdtStates: 0,
              topologyLayouts: 0,
              networkPolicies: 0,
              benchmarks: 0,
            },
            sync: {
              totalOperations: 0,
              pendingOperations: 0,
              appliedOperations: 0,
              conflictedOperations: 0,
              rejectedOperations: 0,
              checkpoints: 0,
              lastSuccessfulSyncAt: null,
              openConflicts: 0,
              totalConflicts: 0,
            },
            auditPermission: role === 'owner',
            recentActivityStatus: role === 'owner' ? 'ok' : 'restricted',
            recentActivity: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes(`/v1/workspaces/${WORKSPACE_ID}/projects/slug-availability`)) {
      return new Response(JSON.stringify({ slug: 'updated-replica', available: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes(`/v1/workspaces/${WORKSPACE_ID}/audit-events`)) {
      return new Response(
        JSON.stringify({
          events: [
            {
              id: '00000000-0000-4000-8000-000000000099',
              workspaceId: WORKSPACE_ID,
              actorId: '00000000-0000-4000-8000-0000000001a1',
              action: 'project.updated',
              resourceType: 'project',
              resourceId: PROJECT_ID,
              outcome: 'success',
              metadata: { name: 'Offline Replica', slug: 'abcd-test', projectId: PROJECT_ID },
              requestId: 'req-1234',
              createdAt: '2026-12-31T05:50:00.000Z',
            },
          ],
          nextCursor: null,
          hasMore: false,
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
    if (url.includes(`/v1/projects/${PROJECT_ID}/devices`)) {
      return new Response(JSON.stringify({ devices: [], storageStatus: 'postgres' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (init?.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderProjectRoute(initialEntry = '/w/synclab-test/p/abcd-test/settings') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <QueryClientProvider client={queryClient}>
              <MemoryRouter initialEntries={[initialEntry]}>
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
                      <Route
                        path="/w/:workspaceSlug/p/:projectSlug/settings"
                        element={<ProjectDetailPage mode="settings" />}
                      />
                      <Route
                        path="/w/:workspaceSlug/projects"
                        element={<div>Projects Directory</div>}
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

describe('ProjectSettingsDialog', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens in-place from the Settings tab without unmounting the overview and closes cleanly', async () => {
    const user = userEvent.setup();
    stubApi('owner');
    renderProjectRoute('/w/synclab-test/p/abcd-test');

    const settingsBtn = await screen.findByRole('button', { name: 'Settings' });
    await user.click(settingsBtn);

    const dialog = await screen.findByRole('dialog', {}, { timeout: 10000 });
    expect(within(dialog).getByRole('heading', { name: 'Project settings' })).toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: 'General' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Close project settings' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('guards unsaved changes, navigates sections, requires typed slug for delete, and passes axe', async () => {
    const user = userEvent.setup();
    const fetchMock = stubApi('owner');
    const { container } = renderProjectRoute('/w/synclab-test/p/abcd-test/settings');

    const dialog = await screen.findByRole('dialog', {}, { timeout: 10000 });
    const nameInput = await within(dialog).findByLabelText(/name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Updated Replica');

    // Attempt to switch section while dirty -> AlertDialog confirmation
    await user.click(within(dialog).getByRole('button', { name: 'Access & permissions' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(await within(dialog).findByText('Your effective role')).toBeInTheDocument();

    // Danger zone typed confirmation
    await user.click(within(dialog).getByRole('button', { name: 'Danger zone' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Delete permanently' }));
    const confirmInput = await screen.findByLabelText(/to confirm/i);
    const submitDelete = screen.getByRole('button', { name: 'Delete project' });
    expect(submitDelete).toBeDisabled();
    await user.type(confirmInput, 'wrong-slug');
    expect(submitDelete).toBeDisabled();
    await user.clear(confirmInput);
    await user.type(confirmInput, 'abcd-test');
    expect(submitDelete).toBeEnabled();

    const results = await axe.run(container);
    expect(results.violations).toEqual([]);

    await user.click(submitDelete);
    await waitFor(() => {
      expect(screen.getByText('Projects Directory')).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `http://localhost:4000/v1/workspaces/${WORKSPACE_ID}/projects/${PROJECT_ID}`,
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('opens audit section from deep link and restricts audit access for viewers', async () => {
    stubApi('viewer');
    renderProjectRoute('/w/synclab-test/p/abcd-test/settings?section=audit');

    const dialog = await screen.findByRole('dialog', {}, { timeout: 10000 });
    expect(await within(dialog).findByText('Audit access restricted')).toBeInTheDocument();
  });

  it('renders server-filtered audit events and opens the audit event inspector for owners', async () => {
    const user = userEvent.setup();
    stubApi('owner');
    renderProjectRoute('/w/synclab-test/p/abcd-test/settings?section=audit');

    const dialog = await screen.findByRole('dialog', {}, { timeout: 10000 });
    await user.click(await within(dialog).findByRole('button', { name: 'Inspect latest' }));
    expect(await screen.findByText('Sanitized metadata')).toBeInTheDocument();
  });
});
