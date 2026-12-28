import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidSlug, normalizeSlug } from '@synclab/permissions';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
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
        <div>
          <PermissionGate role="viewer" permission="project:delete" fallback={<span>Denied</span>}>
            <span>Delete Button</span>
          </PermissionGate>
          <PermissionGate role="owner" permission="workspace:transfer_ownership">
            <span>Transfer Action</span>
          </PermissionGate>
          <RoleBadge role="admin" />
          <PermissionMatrix currentRole="editor" />
        </div>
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
      await screen.findByRole('heading', { name: 'Accept workspace invitation' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.search).toBe('');
    });
    expect(screen.getByText('Sign in required')).toBeInTheDocument();
  });

  it('redirects unauthenticated users from /workspaces/new to sign-in', async () => {
    renderAt('/workspaces/new');
    expect(await screen.findByRole('heading', { name: 'Welcome to SyncLab' })).toBeInTheDocument();
  });

  it('blocks unauthenticated access to project data foundation route honestly', async () => {
    renderAt('/w/demo/p/sync/data');
    expect(await screen.findByRole('heading', { name: 'Data Foundation' })).toBeInTheDocument();
    expect(screen.getByText('Authentication required')).toBeInTheDocument();
  });
});
