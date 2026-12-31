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

import WorkspacesPage from '../features/workspaces/WorkspacesPage';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

const SAMPLE_WORKSPACES = [
  {
    id: 'ws-1',
    name: 'SyncLab Test',
    slug: 'synclab-test',
    description: null,
    type: 'team' as const,
    status: 'active' as const,
    role: 'owner' as const,
    memberCount: 1,
    projectCount: 0,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-30T10:00:00.000Z',
  },
  {
    id: 'ws-2',
    name: 'Alpha Sandbox',
    slug: 'alpha-sandbox',
    description: 'Local CRDT playground',
    type: 'personal' as const,
    status: 'active' as const,
    role: 'owner' as const,
    memberCount: 1,
    projectCount: 0,
    createdAt: '2026-12-28T10:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
  },
  {
    id: 'ws-3',
    name: 'Distributed Lab',
    slug: 'distributed-lab',
    description: 'Vector clock tests',
    type: 'team' as const,
    status: 'active' as const,
    role: 'editor' as const,
    memberCount: 3,
    projectCount: 2,
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-27T10:00:00.000Z',
  },
];

function renderWorkspaces(openCreateWorkspaceDialog = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <QueryClientProvider client={queryClient}>
              <MemoryRouter initialEntries={['/workspaces']}>
                <Routes>
                  <Route
                    element={<Outlet context={{ config: testConfig, openCreateWorkspaceDialog }} />}
                  >
                    <Route path="/workspaces" element={<WorkspacesPage />} />
                    <Route path="/w/:slug" element={<div>Workspace detail</div>} />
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

describe('WorkspacesPage compact redesign', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders compact header, cards without placeholder text, search, view toggle persistence, and passes axe-core', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ workspaces: SAMPLE_WORKSPACES }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const { container } = renderWorkspaces();

    expect(await screen.findByText('SyncLab Test')).toBeInTheDocument();
    expect(screen.queryByText(/independent security and tenant boundary/i)).not.toBeInTheDocument();
    expect(screen.queryByText('No description provided.')).not.toBeInTheDocument();
    expect(screen.getByText('3 workspaces')).toBeInTheDocument();

    // Only one slug occurrence per card (no duplicate footer slug)
    expect(screen.getAllByText('/synclab-test')).toHaveLength(1);

    // Search by description
    const searchInput = screen.getByPlaceholderText('Search workspaces...');
    await user.type(searchInput, 'CRDT');
    expect(screen.getByText('1 of 3 workspaces')).toBeInTheDocument();
    expect(screen.getByText('Alpha Sandbox')).toBeInTheDocument();
    expect(screen.queryByText('SyncLab Test')).not.toBeInTheDocument();

    // Clear filters brings all 3 back
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('3 workspaces')).toBeInTheDocument();

    // No matching workspaces state
    await user.type(searchInput, 'nonexistent-xyz');
    expect(screen.getByText('No matching workspaces')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));

    // Contextual menu shows authorized actions only
    await user.click(screen.getByRole('button', { name: 'Actions for Distributed Lab' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Open workspace')).toBeInTheDocument();
    expect(within(menu).getByText('Manage members')).toBeInTheDocument();
    expect(within(menu).getByText('Leave workspace')).toBeInTheDocument();
    expect(within(menu).queryByText('Delete workspace')).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Axe check in grid view
    const gridAxe = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(gridAxe.violations).toEqual([]);

    // Switch to list view and verify persistence
    await user.click(screen.getByRole('radio', { name: 'List view' }));
    expect(window.localStorage.getItem('synclab-workspaces-view')).toBe('list');
    expect(screen.getByText('Workspace')).toBeInTheDocument();

    const listAxe = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(listAxe.violations).toEqual([]);
  });

  it('shows intentional empty state when user has zero workspaces', async () => {
    const openCreate = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ workspaces: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    renderWorkspaces(openCreate);
    expect(await screen.findByText('No workspaces yet')).toBeInTheDocument();
    expect(screen.queryByText('0 workspaces')).not.toBeInTheDocument();
  });

  it('shows error state with retry instead of empty state when request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { code: 'SERVER_ERROR', message: 'Boom' } }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    renderWorkspaces();
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.queryByText('No workspaces yet')).not.toBeInTheDocument();
  });
});
