import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MotionProvider,
  ProjectAvatar,
  ThemeProvider,
  ToastProvider,
  TooltipProvider,
  getProjectInitials,
} from '@synclab/ui';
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

import ProjectDetailPage from '../features/projects/ProjectDetailPage';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

const WS = {
  id: 'ws-1',
  name: 'Alpha WS',
  slug: 'alpha-ws',
  description: null,
  type: 'team' as const,
  status: 'active' as const,
  role: 'owner' as const,
  memberCount: 1,
  projectCount: 1,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-30T10:00:00.000Z',
};

const PROJECT = {
  id: 'proj-1',
  workspaceId: 'ws-1',
  name: 'Sync Engine',
  slug: 'sync-engine',
  description: 'Core CRDT tests',
  status: 'active' as const,
  createdAt: '2026-12-21T10:00:00.000Z',
  updatedAt: '2026-12-30T10:00:00.000Z',
};

describe('ProjectAvatar & slug-gated project editing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('extracts up to two uppercase initials separated by spaces', () => {
    expect(getProjectInitials('Sync')).toBe('S');
    expect(getProjectInitials('CRDT Engine')).toBe('CE');
    expect(getProjectInitials('Offline Replica Lab')).toBe('OR');
    expect(getProjectInitials('   ')).toBe('P');
  });

  it('uses deterministic signature 3D gradient styles per initial combination', () => {
    const { rerender } = render(<ProjectAvatar name="Sync" />);
    const syncStyle = screen.getByRole('img', { name: 'Sync' }).getAttribute('style');

    rerender(<ProjectAvatar name="Sandbox" />);
    const sandboxStyle = screen.getByRole('img', { name: 'Sandbox' }).getAttribute('style');
    expect(sandboxStyle).toBe(syncStyle);

    rerender(<ProjectAvatar name="Alpha Beta" />);
    expect(screen.getByRole('img', { name: 'Alpha Beta' })).toHaveTextContent('AB');
  });

  it('maps every starting letter A–Z to a unique 3D gradient palette', () => {
    const styles = new Set<string>();
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const letter of letters) {
      const { unmount } = render(<ProjectAvatar name={`${letter}project`} />);
      const bg = screen.getByRole('img', { name: `${letter}project` }).style.backgroundImage;
      styles.add(bg);
      unmount();
    }
    expect(styles.size).toBe(26);
  });

  it('gates project rename by slug availability and keeps avatar and slug read-only', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/projects/slug-availability')) {
        const slug = new URL(url).searchParams.get('slug') ?? '';
        return new Response(JSON.stringify({ slug, available: slug !== 'taken-project' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (init?.method === 'PATCH' && url.endsWith('/v1/workspaces/ws-1/projects/proj-1')) {
        const body = JSON.parse(String(init.body ?? '{}')) as {
          name?: string;
          description?: string | null;
        };
        return new Response(
          JSON.stringify({
            project: {
              ...PROJECT,
              name: body.name ?? PROJECT.name,
              description: body.description ?? PROJECT.description,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/v1/workspaces/ws-1/projects/sync-engine')) {
        return new Response(JSON.stringify({ project: PROJECT }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/workspaces/alpha-ws')) {
        return new Response(JSON.stringify({ workspace: WS }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <QueryClientProvider client={queryClient}>
                <MemoryRouter initialEntries={['/w/alpha-ws/p/sync-engine/settings']}>
                  <Routes>
                    <Route
                      element={
                        <Outlet
                          context={{ config: testConfig, openCreateWorkspaceDialog: vi.fn() }}
                        />
                      }
                    >
                      <Route
                        path="/w/:workspaceSlug/p/:projectSlug/settings"
                        element={<ProjectDetailPage mode="settings" />}
                      />
                    </Route>
                  </Routes>
                </MemoryRouter>
              </QueryClientProvider>
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );

    const nameInput = await screen.findByLabelText(/^Name/i, {}, { timeout: 10000 });
    const slugInput = screen.getByLabelText(/^Slug$/i);
    const saveBtn = screen.getByRole('button', { name: 'Save changes' });

    expect(slugInput).toHaveAttribute('readonly');
    expect(saveBtn).toBeDisabled();
    expect(screen.getByText(/Auto-generated 3D avatar from project initials/i)).toBeInTheDocument();

    // Taken slug blocks rename
    const dialog = screen.getByRole('dialog');
    await user.clear(nameInput);
    await user.type(nameInput, 'Taken Project');
    expect(await within(dialog).findByText('Unavailable')).toBeInTheDocument();
    expect(saveBtn).toBeDisabled();

    // Available slug enables rename and sends only name + description
    await user.clear(nameInput);
    await user.type(nameInput, 'Edge Replica');
    expect(await screen.findByText('Available')).toBeInTheDocument();
    expect(saveBtn).toBeEnabled();

    await user.click(saveBtn);
    await waitFor(() => {
      const patch = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url).endsWith('/v1/workspaces/ws-1/projects/proj-1') && init?.method === 'PATCH',
      );
      expect(patch).toBeDefined();
      expect(JSON.parse(String(patch?.[1]?.body ?? '{}'))).toEqual({
        name: 'Edge Replica',
        description: 'Core CRDT tests',
      });
    });
  });
});
