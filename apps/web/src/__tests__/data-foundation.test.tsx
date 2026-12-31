import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

import DataFoundationPage from '../features/data-foundation/DataFoundationPage';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

const WS_ID = '2dd1f7f9-f9d0-43c4-8d5f-47f2a7812732';
const PROJ_ID = 'ea679835-6fd0-49e0-8ee6-31841fc8ed0a';

const WORKSPACE = {
  id: WS_ID,
  name: 'SyncLab Test',
  slug: 'synclab-test',
  description: null,
  type: 'team' as const,
  status: 'active' as const,
  avatarConfig: null,
  role: 'owner' as const,
  memberCount: 1,
  projectCount: 1,
  createdAt: '2026-12-30T00:00:00.000Z',
  updatedAt: '2026-12-31T00:00:00.000Z',
};

const PROJECT = {
  id: PROJ_ID,
  workspaceId: WS_ID,
  name: 'Offline Replica',
  slug: 'abcd-test',
  description: null,
  status: 'active' as const,
  createdAt: '2026-12-31T00:00:00.000Z',
  updatedAt: '2026-12-31T05:00:00.000Z',
};

function renderPage(queryClient?: QueryClient) {
  const client =
    queryClient ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  return {
    queryClient: client,
    ...render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <QueryClientProvider client={client}>
                <MemoryRouter initialEntries={['/w/synclab-test/p/abcd-test/data']}>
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
                          path="/w/:workspaceSlug/p/:projectSlug/data"
                          element={<DataFoundationPage />}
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
    ),
  };
}

describe('DataFoundationPage collections integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('removes obsolete Storage contract banner, lists collections, filters, and passes axe', async () => {
    const user = userEvent.setup();
    const collections = [
      {
        id: 'col-1',
        workspaceId: WS_ID,
        projectId: PROJ_ID,
        name: 'Orders',
        slug: 'orders',
        description: 'Customer orders',
        schemaDefinition: { type: 'object' },
        schemaVersion: 2,
        conflictStrategy: 'manual' as const,
        createdAt: '2026-12-31T01:00:00.000Z',
        updatedAt: '2026-12-31T04:00:00.000Z',
        archivedAt: null,
      },
      {
        id: 'col-2',
        workspaceId: WS_ID,
        projectId: PROJ_ID,
        name: 'Legacy Notes',
        slug: 'legacy-notes',
        description: null,
        schemaDefinition: {},
        schemaVersion: 1,
        conflictStrategy: 'last_write_wins' as const,
        createdAt: '2026-12-30T01:00:00.000Z',
        updatedAt: '2026-12-30T04:00:00.000Z',
        archivedAt: '2026-12-31T02:00:00.000Z',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/v1/workspaces/synclab-test')) {
          return new Response(JSON.stringify({ workspace: WORKSPACE }), { status: 200 });
        }
        if (url.endsWith(`/v1/workspaces/${WS_ID}/projects/abcd-test`)) {
          return new Response(JSON.stringify({ project: PROJECT }), { status: 200 });
        }
        if (url.endsWith(`/v1/workspaces/${WS_ID}/projects/${PROJ_ID}/collections`)) {
          return new Response(JSON.stringify({ collections }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    const { container } = renderPage();

    await waitFor(() => {
      expect(screen.getByText('Orders')).toBeInTheDocument();
      expect(screen.getByText('Legacy Notes')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Storage contract layer only/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Phases 07–13/i)).not.toBeInTheDocument();

    // Filter search narrows results honestly
    await user.type(screen.getByRole('searchbox', { name: 'Search collections' }), 'orders');
    expect(screen.getByText('Orders')).toBeInTheDocument();
    expect(screen.queryByText('Legacy Notes')).not.toBeInTheDocument();

    const axeResult = await axe.run(container);
    expect(axeResult.violations).toEqual([]);
  });

  it('retries cleanly on recoverable failure and shows empty state when server returns []', async () => {
    const user = userEvent.setup();
    let attempts = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/v1/workspaces/synclab-test')) {
          return new Response(JSON.stringify({ workspace: WORKSPACE }), { status: 200 });
        }
        if (url.endsWith(`/v1/workspaces/${WS_ID}/projects/abcd-test`)) {
          return new Response(JSON.stringify({ project: PROJECT }), { status: 200 });
        }
        if (url.endsWith(`/v1/workspaces/${WS_ID}/projects/${PROJ_ID}/collections`)) {
          attempts += 1;
          if (attempts === 1) {
            return new Response(JSON.stringify({ error: { code: 'DATABASE_ERROR' } }), {
              status: 500,
            });
          }
          return new Response(JSON.stringify({ collections: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Collections unavailable')).toBeInTheDocument();
    });
    expect(screen.queryByText(/No collections yet/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => {
      expect(screen.getByText('No collections yet')).toBeInTheDocument();
    });
    expect(attempts).toBe(2);
  });

  it('shows accurate 503 configuration error without misreporting empty list', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/v1/workspaces/synclab-test')) {
          return new Response(JSON.stringify({ workspace: WORKSPACE }), { status: 200 });
        }
        if (url.endsWith(`/v1/workspaces/${WS_ID}/projects/abcd-test`)) {
          return new Response(JSON.stringify({ project: PROJECT }), { status: 200 });
        }
        if (url.endsWith(`/v1/workspaces/${WS_ID}/projects/${PROJ_ID}/collections`)) {
          return new Response(JSON.stringify({ error: { code: 'DATABASE_UNAVAILABLE' } }), {
            status: 503,
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Collection storage is not configured on the API server/i),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/Direct PostgreSQL storage is not configured/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/No collections yet/i)).not.toBeInTheDocument();
  });
});
