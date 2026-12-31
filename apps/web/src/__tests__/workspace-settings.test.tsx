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

import WorkspaceSettingsPage from '../features/workspaces/WorkspaceSettingsPage';
import { loadWorkspaceAvatarPreferences } from '../features/workspaces/useWorkspaceAvatarPreferences';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

const MOCK_WORKSPACE = {
  id: '00000000-0000-4000-8000-0000000000aa',
  name: 'Alpha Lab',
  slug: 'alpha-lab',
  description: 'Initial description',
  type: 'team' as const,
  status: 'active' as const,
  avatarConfig: null as {
    palette: string | null;
    geometry: string | null;
    variation: number;
  } | null,
  role: 'owner' as const,
  memberCount: 1,
  projectCount: 0,
  createdAt: '2026-12-30T00:00:00.000Z',
  updatedAt: '2026-12-30T00:00:00.000Z',
};

function renderSettings() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <QueryClientProvider client={queryClient}>
              <MemoryRouter initialEntries={['/w/alpha-lab/settings']}>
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
                        path="/w/:workspaceSlug/settings"
                        element={<WorkspaceSettingsPage />}
                      />
                      <Route path="/workspaces" element={<div>Workspaces List</div>} />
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

describe('WorkspaceSettingsPage compact identity & avatar dialog', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps Settings compact, opens Customize workspace avatar dialog without upload, enforces draft/save/cancel, and gates rename by slug availability', async () => {
    const user = userEvent.setup();
    let currentWorkspace: Omit<typeof MOCK_WORKSPACE, 'description'> & {
      description: string | null;
    } = { ...MOCK_WORKSPACE };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/v1/workspaces/slug-availability')) {
        const parsed = new URL(url);
        const slug = parsed.searchParams.get('slug') ?? '';
        const available = slug !== 'taken-name';
        return new Response(JSON.stringify({ slug, available, scope: 'global' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (init?.method === 'PATCH' && url.endsWith(`/v1/workspaces/${MOCK_WORKSPACE.id}`)) {
        const body = JSON.parse(String(init.body ?? '{}')) as {
          name?: string;
          description?: string | null;
          avatarConfig?: {
            palette: string | null;
            geometry: string | null;
            variation: number;
          } | null;
        };
        currentWorkspace = {
          ...currentWorkspace,
          name: body.name ?? currentWorkspace.name,
          description:
            body.description !== undefined ? body.description : currentWorkspace.description,
          avatarConfig:
            body.avatarConfig !== undefined ? body.avatarConfig : currentWorkspace.avatarConfig,
        };
        return new Response(JSON.stringify({ workspace: currentWorkspace }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/workspaces/alpha-lab')) {
        return new Response(JSON.stringify({ workspace: currentWorkspace }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container, baseElement } = renderSettings();

    const nameInput = await screen.findByLabelText(/Workspace name/i);
    const slugInput = screen.getByLabelText(/^Slug$/i);
    const saveDetailsBtn = screen.getByRole('button', { name: 'Save changes' });

    // No permanently visible geometry/palette pickers or upload button on Settings page
    expect(screen.queryByRole('radiogroup', { name: 'Workspace gradient palettes' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Upload custom image/i })).toBeNull();
    expect(screen.queryByText(/Deterministic geometric 3D workspace avatar/i)).toBeNull();
    expect(slugInput).toHaveAttribute('readonly');
    expect(saveDetailsBtn).toBeDisabled();

    // Open Customize workspace avatar dialog
    await user.click(screen.getByRole('button', { name: 'Customize avatar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Customize workspace avatar' });
    const d = within(dialog);

    // No upload controls inside dialog
    expect(d.queryByRole('button', { name: /Upload/i })).toBeNull();
    expect(d.queryByRole('button', { name: /Use generated avatar/i })).toBeNull();

    // 10 visual geometry tiles + 26 circular rounded-full palette swatches
    expect(d.getAllByRole('radio', { name: /.+/ }).length).toBe(36);
    const paletteGroup = d.getByRole('radiogroup', { name: 'Workspace gradient palettes' });
    const swatches = paletteGroup.querySelectorAll('button');
    expect(swatches).toHaveLength(26);
    for (const swatch of swatches) {
      expect(swatch.className).toContain('rounded-full');
    }

    // Selecting geometry & palette updates draft ONLY — does NOT persist until Save
    const dialogSave = d.getByRole('button', { name: 'Save changes' });
    expect(dialogSave).toBeDisabled();
    await user.click(d.getByRole('radio', { name: 'Orbit' }));
    await user.click(d.getByRole('radio', { name: 'Cobalt' }));
    expect(dialogSave).toBeEnabled();
    expect(loadWorkspaceAvatarPreferences(MOCK_WORKSPACE.id).palette).toBeNull();

    // Cancel discards draft
    await user.click(d.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Customize workspace avatar' })).toBeNull();
    expect(loadWorkspaceAvatarPreferences(MOCK_WORKSPACE.id).palette).toBeNull();

    // Reopen via icon-only button, test variation shuffle + restore default, then save Orbit + Cobalt
    const editBtn = screen.getByRole('button', { name: 'Edit workspace avatar' });
    await user.click(editBtn);
    const dialog2 = await screen.findByRole('dialog', { name: 'Customize workspace avatar' });
    const d2 = within(dialog2);
    const restoreBtn = d2.getByRole('button', { name: 'Restore default' });
    expect(restoreBtn).toBeDisabled();
    await user.click(d2.getByRole('button', { name: 'Generate variation' }));
    expect(restoreBtn).toBeEnabled();
    await user.click(restoreBtn);
    expect(restoreBtn).toBeDisabled();

    await user.click(d2.getByRole('radio', { name: 'Orbit' }));
    await user.click(d2.getByRole('radio', { name: 'Cobalt' }));

    const dialogAxe = await axe.run(baseElement, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(dialogAxe.violations).toEqual([]);

    await user.click(d2.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Customize workspace avatar' })).toBeNull();
    });
    const avatarPatchCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url).endsWith(`/v1/workspaces/${MOCK_WORKSPACE.id}`) &&
        init?.method === 'PATCH' &&
        String(init?.body ?? '').includes('avatarConfig'),
    );
    expect(avatarPatchCall).toBeDefined();
    expect(JSON.parse(String(avatarPatchCall?.[1]?.body ?? '{}'))).toEqual({
      avatarConfig: { palette: 'cobalt', geometry: 'orbit', variation: 0 },
    });
    expect(editBtn).toHaveFocus();
    expect(loadWorkspaceAvatarPreferences(MOCK_WORKSPACE.id)).toMatchObject({
      mode: 'generated',
      geometry: 'orbit',
      palette: 'cobalt',
    });

    // Slug-gated workspace rename still works
    await user.clear(nameInput);
    await user.type(nameInput, 'Taken Name');
    expect(await screen.findByText('Unavailable')).toBeInTheDocument();
    expect(saveDetailsBtn).toBeDisabled();

    await user.clear(nameInput);
    await user.type(nameInput, 'Edge Lab');
    expect(await screen.findByText('Available')).toBeInTheDocument();
    expect(saveDetailsBtn).toBeEnabled();

    await user.click(saveDetailsBtn);
    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          String(url).endsWith(`/v1/workspaces/${MOCK_WORKSPACE.id}`) &&
          init?.method === 'PATCH' &&
          !String(init?.body ?? '').includes('avatarConfig'),
      );
      expect(patchCall).toBeDefined();
      expect(JSON.parse(String(patchCall?.[1]?.body ?? '{}'))).toEqual({
        name: 'Edge Lab',
        description: 'Initial description',
      });
    });

    const pageAxe = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(pageAxe.violations).toEqual([]);
  });

  it('keeps the workspace avatar static without edit triggers when read-only', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            workspace: {
              ...MOCK_WORKSPACE,
              role: 'viewer',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    renderSettings();
    await screen.findByText('Workspace identity');
    expect(screen.queryByRole('button', { name: 'Customize avatar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit workspace avatar' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Customize workspace avatar' })).toBeNull();
  });

  it('keeps the avatar dialog open with an error and leaves cache untouched when cloud save fails', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === 'PATCH' && url.endsWith(`/v1/workspaces/${MOCK_WORKSPACE.id}`)) {
          return new Response(JSON.stringify({ error: { code: 'SERVER_ERROR' } }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ workspace: MOCK_WORKSPACE }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    renderSettings();
    await user.click(await screen.findByRole('button', { name: 'Edit workspace avatar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Customize workspace avatar' });
    const d = within(dialog);
    await user.click(d.getByRole('radio', { name: 'Waves' }));
    await user.click(d.getByRole('button', { name: 'Save changes' }));

    expect(await d.findByText('Request could not be completed.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Customize workspace avatar' })).toBeInTheDocument();
    expect(loadWorkspaceAvatarPreferences(MOCK_WORKSPACE.id).geometry).toBeNull();
  });

  it.each(['admin', 'editor', 'viewer'] as const)(
    'shows Leave workspace for %s role and calls /leave on confirmation',
    async (role) => {
      const user = userEvent.setup();
      const nonOwnerWorkspace = { ...MOCK_WORKSPACE, role };
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === 'POST' && url.endsWith(`/v1/workspaces/${MOCK_WORKSPACE.id}/leave`)) {
          return new Response(null, { status: 204 });
        }
        return new Response(JSON.stringify({ workspace: nonOwnerWorkspace }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      renderSettings();
      const leaveButton = await screen.findByRole('button', { name: 'Leave workspace' });
      expect(screen.queryByRole('button', { name: 'Delete permanently' })).toBeNull();

      await user.click(leaveButton);
      const dialog = await screen.findByRole('alertdialog', {
        name: `Leave "${MOCK_WORKSPACE.name}"?`,
      });
      await user.click(within(dialog).getByRole('button', { name: 'Leave workspace' }));

      expect(await screen.findByText('Workspaces List')).toBeInTheDocument();
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            String(input).endsWith(`/v1/workspaces/${MOCK_WORKSPACE.id}/leave`) &&
            init?.method === 'POST',
        ),
      ).toBe(true);
    },
  );
});
