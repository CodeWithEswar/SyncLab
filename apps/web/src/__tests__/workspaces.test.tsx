import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidSlug, normalizeSlug } from '@synclab/permissions';
import {
  AvatarGroup,
  MotionProvider,
  ThemeProvider,
  ToastProvider,
  TooltipProvider,
} from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import { CreateWorkspaceDialog } from '../features/workspaces/CreateWorkspaceDialog';
import {
  PermissionGate,
  PermissionMatrix,
  RoleBadge,
} from '../features/permissions/PermissionGate';
import { usePreferencesStore } from '../stores/preferences-store';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

function renderAt(path: string) {
  const router = createTestRouter(testConfig, [path]);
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

describe('@synclab/web Phase 05 Workspaces & Governance', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    usePreferencesStore.getState().resetAllPreferences();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('API offline in unit test')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('normalizes and validates workspace/project slugs cleanly', () => {
    expect(normalizeSlug('  Core Sync Platform!!  ')).toBe('core-sync-platform');
    expect(isValidSlug('core-sync-platform')).toBe(true);
    expect(isValidSlug('-bad-slug')).toBe(false);
    expect(isValidSlug('UPPERCASE')).toBe(false);
    expect(isValidSlug('has space')).toBe(false);
  });

  it('renders PermissionGate, PermissionMatrix, and RoleBadge accurately', () => {
    render(
      <ThemeProvider defaultMode="dark">
        <TooltipProvider>
          <div>
            <PermissionGate
              role="viewer"
              permission="project:delete"
              fallback={<span>Denied</span>}
            >
              <span>Delete Button</span>
            </PermissionGate>
            <PermissionGate role="owner" permission="workspace:transfer_ownership">
              <span>Transfer Action</span>
            </PermissionGate>
            <RoleBadge role="admin" />
            <PermissionMatrix currentRole="editor" />
          </div>
        </TooltipProvider>
      </ThemeProvider>,
    );

    expect(screen.getByText('Denied')).toBeInTheDocument();
    expect(screen.queryByText('Delete Button')).not.toBeInTheDocument();
    expect(screen.getByText('Transfer Action')).toBeInTheDocument();
    expect(screen.getByText('You')).toBeInTheDocument();
  });

  it('blocks unauthenticated and guest users from /workspaces honestly', async () => {
    const { container } = renderAt('/workspaces');

    expect(await screen.findByRole('heading', { name: 'Workspaces' })).toBeInTheDocument();
    expect(screen.getByText('Authentication required')).toBeInTheDocument();
    expect(screen.getByText(/Guest sessions are isolated locally/i)).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it('strips ?token= query parameter immediately on /invitations/accept', async () => {
    window.history.replaceState({}, '', '/invitations/accept?token=secret-test-token-123');
    renderAt('/invitations/accept');

    expect(
      await screen.findByRole('heading', { name: 'Invitation unavailable' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.search).toBe('');
    });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('redirects unauthenticated users from /workspaces/new to sign-in', async () => {
    renderAt('/workspaces/new');
    expect(await screen.findByRole('heading', { name: 'Welcome to SyncLab' })).toBeInTheDocument();
  });

  it('renders CreateWorkspaceDialog with slug auto-fill, validation, cancel, and passes axe-core', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { baseElement } = render(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <QueryClientProvider client={queryClient}>
                <AuthProvider config={testConfig} clientOverride={null}>
                  <MemoryRouter>
                    <CreateWorkspaceDialog open onOpenChange={onOpenChange} config={testConfig} />
                  </MemoryRouter>
                </AuthProvider>
              </QueryClientProvider>
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Create workspace' });
    expect(dialog).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create workspace' }));
    expect(await screen.findByText('Workspace name is required.')).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Name/i);
    await user.type(nameInput, 'Core Sync Lab');
    expect(screen.getByLabelText(/Slug/i)).toHaveValue('core-sync-lab');
    expect(screen.getByText('13/80')).toBeInTheDocument();
    expect(screen.getByText('13/64')).toBeInTheDocument();
    expect(screen.getByText('0/400')).toBeInTheDocument();

    const results = await axe.run(baseElement, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('blocks unauthenticated access to project data foundation route honestly', async () => {
    renderAt('/w/demo/p/sync/data');
    expect(await screen.findByRole('heading', { name: 'Welcome to SyncLab' })).toBeInTheDocument();
    expect(screen.getByText('Sign in to access your cloud workspace.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Data Foundation' })).not.toBeInTheDocument();
  });

  it('renders AvatarGroup with styled hover tooltips and accurate +N overflow pill', async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider delayDuration={0}>
        <AvatarGroup
          members={[
            { id: 'u1', name: 'Alice Owner' },
            { id: 'u2', name: 'Bob Admin' },
            { id: 'u3', name: 'Carol Editor' },
            { id: 'u4', name: 'Dan Viewer' },
          ]}
          totalCount={7}
          max={4}
          size="xs"
        />
      </TooltipProvider>,
    );
    expect(screen.getByRole('group', { name: '7 members' })).toBeInTheDocument();
    const aliceAvatar = screen.getByRole('img', { name: 'Alice Owner' });
    expect(aliceAvatar).toBeInTheDocument();
    expect(screen.getByText('+3')).toBeInTheDocument();

    await user.hover(aliceAvatar);
    expect(await screen.findByRole('tooltip', { name: 'Alice Owner' })).toBeInTheDocument();
  });
});
