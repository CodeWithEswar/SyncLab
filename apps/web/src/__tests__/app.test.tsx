import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnvValidationError } from '@synclab/config';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { filterCommands, type AppCommand } from '../app/registry/commands';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import {
  PREFERENCES_STORAGE_KEY,
  loadPersistedPreferences,
  usePreferencesStore,
} from '../stores/preferences-store';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

function renderShell(initialEntries: string[] = ['/overview']) {
  const router = createTestRouter(testConfig, initialEntries);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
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
  return { ...view, router, queryClient };
}

describe('@synclab/web Phase 03 Application Shell', () => {
  beforeEach(() => {
    window.localStorage.clear();
    usePreferencesStore.getState().resetAllPreferences();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('API offline in unit test')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders Overview command center with honest readiness and unreachable API state', async () => {
    renderShell(['/overview']);

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getAllByText('0.1.0-alpha.1').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Local engine')).toBeInTheDocument();
    expect(screen.getAllByText('Supabase unconfigured')[0]).toBeInTheDocument();
    expect(await screen.findByText('Backend API unreachable')).toBeInTheDocument();
  });

  it('navigates across Settings and Help via sidebar and updates breadcrumbs', async () => {
    const user = userEvent.setup();
    renderShell(['/overview']);

    await screen.findByRole('heading', { name: 'Overview' });
    await user.click(screen.getByRole('button', { name: 'Settings' }));

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent(
      'SyncLab/System/Settings',
    );

    await user.click(screen.getByRole('button', { name: 'Help' }));
    expect(
      await screen.findByRole('heading', { name: 'Help Center', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search Help Center' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent(
      'SyncLab/System/Help',
    );
  });

  it('persists sidebar collapse toggle via Ctrl+B and ignores corrupted storage', async () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, '{not-valid-json');
    expect(loadPersistedPreferences().sidebarCollapsed).toBe(false);

    const user = userEvent.setup();
    renderShell(['/overview']);
    await screen.findByRole('heading', { name: 'Overview' });

    await user.keyboard('{Control>}b{/Control}');
    expect(usePreferencesStore.getState().sidebarCollapsed).toBe(true);
    const stored = JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}');
    expect(stored.sidebarCollapsed).toBe(true);
  });

  it('opens Command Palette with Ctrl+K, filters commands, navigates, and dismisses with Escape', async () => {
    const user = userEvent.setup();
    renderShell(['/overview']);
    await screen.findByRole('heading', { name: 'Overview' });

    await user.keyboard('{Control>}k{/Control}');
    const combobox = await screen.findByRole('combobox');
    expect(combobox).toHaveFocus();

    await user.type(combobox, 'settings');
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('excludes unavailable commands during filtering', () => {
    const commands: AppCommand[] = [
      {
        id: 'avail',
        title: 'Open Settings',
        category: 'Navigation',
        icon: 'settings',
        isAvailable: () => true,
        execute: () => undefined,
      },
      {
        id: 'hidden',
        title: 'Secret Sync Action',
        category: 'Workspace',
        icon: 'play',
        isAvailable: () => false,
        execute: () => undefined,
      },
    ];

    expect(filterCommands(commands, '')).toHaveLength(1);
    expect(filterCommands(commands, 'secret')).toHaveLength(0);
    expect(filterCommands(commands, 'settings')[0]?.id).toBe('avail');
  });

  it('renders 404 Not Found page safely for unknown routes', async () => {
    renderShell(['/does-not-exist']);

    expect(await screen.findByRole('heading', { name: 'Lost in the network' })).toBeInTheDocument();
    expect(screen.getByText('Requested path: /does-not-exist')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to overview' })).toBeInTheDocument();
  });

  it('catches rendering errors inside ErrorBoundary with recovery controls', () => {
    function BrokenComponent(): never {
      throw new Error('Boom in render');
    }

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(
        <ThemeProvider defaultMode="dark">
          <MotionProvider>
            <ErrorBoundary>
              <BrokenComponent />
            </ErrorBoundary>
          </MotionProvider>
        </ThemeProvider>,
      );

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('passes axe-core semantic accessibility checks on ApplicationShell + Overview', async () => {
    const { container } = renderShell(['/overview']);
    await screen.findByRole('heading', { name: 'Overview' });

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it('redirects unauthenticated /account to /auth/sign-in and supports isolated guest mode', async () => {
    window.sessionStorage.clear();
    const user = userEvent.setup();
    renderShell(['/account']);

    expect(await screen.findByRole('heading', { name: 'Welcome to SyncLab' })).toBeInTheDocument();
    expect(
      screen.getByText('Google sign-in is unavailable. You can continue as a guest.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Continue as guest' }));
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getByText('Guest Mode')).toBeInTheDocument();
  });

  it('renders Access Denied page cleanly', async () => {
    renderShell(['/access-denied']);
    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeInTheDocument();
    expect(screen.getByText('403')).toBeInTheDocument();
  });

  it('rejects non-http API URLs during frontend env validation', () => {
    expect(() =>
      loadWebConfig({
        VITE_APP_NAME: 'SyncLab',
        VITE_API_BASE_URL: 'javascript:alert(1)',
      }),
    ).toThrow(EnvValidationError);
  });

  it('shows trusted contextual sign-in copy and ignores unsafe external returnTo', async () => {
    renderShell(['/auth/sign-in?returnTo=%2Fworkspaces']);
    expect(await screen.findByText('Sign in to access Workspaces.')).toBeInTheDocument();

    renderShell(['/auth/sign-in?returnTo=https%3A%2F%2Fevil.example%2Fphish']);
    expect(await screen.findByText('Sign in to your engineering workspace.')).toBeInTheDocument();
    expect(screen.queryByText(/evil\.example/i)).not.toBeInTheDocument();
  });

  it('applies stable premium scrollbars to main and keeps DropdownMenu non-modal', async () => {
    const user = userEvent.setup();
    renderShell(['/overview']);
    await screen.findByRole('heading', { name: 'Overview' });

    const main = document.getElementById('main-content');
    expect(main).toHaveClass('scrollbar-premium', 'scrollbar-stable', 'overflow-y-auto');

    await user.click(screen.getByRole('button', { name: 'Change theme' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    // Non-modal DropdownMenu must NOT lock document.body scroll (prevents shell shift).
    expect(document.body.hasAttribute('data-scroll-locked')).toBe(false);
  });

  it('supports keyboard-resizable sidebar and auto-hiding sidebar scrollbar', async () => {
    const user = userEvent.setup();
    renderShell(['/overview']);
    await screen.findByRole('heading', { name: 'Overview' });

    const separator = screen.getByRole('separator', { name: 'Resize sidebar' });
    expect(separator).toHaveAttribute('aria-valuenow', '248');
    separator.focus();
    await user.keyboard('{ArrowRight}');
    expect(usePreferencesStore.getState().sidebarWidth).toBe(260);
    expect(separator).toHaveAttribute('aria-valuenow', '260');

    const navScroll = document.querySelector('.scrollbar-auto-hide');
    expect(navScroll).toHaveAttribute('data-scrolling', 'false');
    if (navScroll) {
      navScroll.dispatchEvent(new Event('scroll'));
    }
    await waitFor(() => expect(navScroll).toHaveAttribute('data-scrolling', 'true'));
  });

  it('keeps sidebar header/footer heights aligned with top navbar and bottom status bar', async () => {
    renderShell(['/overview']);
    await screen.findByRole('heading', { name: 'Overview' });

    const topHeader = document.querySelector('header');
    const sidebarHeader = document.querySelector('aside > div:first-child');
    const statusFooter = screen.getByRole('contentinfo', { name: 'Application status' });
    const sidebarFooter = document.querySelector('aside > div:last-child');

    expect(topHeader).toHaveClass('h-[3.25rem]', 'border-b');
    expect(sidebarHeader).toHaveClass('h-[3.25rem]', 'border-b');
    expect(statusFooter).toHaveClass('h-10', 'border-t');
    expect(sidebarFooter).toHaveClass('h-10', 'border-t');

    const accountBtn = screen.getByRole('button', { name: /— Account menu$/ });
    const searchBtn = screen.getAllByRole('button', { name: 'Search — Open command palette' })[0];
    const themeBtn = screen.getByRole('button', { name: 'Change theme' });
    expect(screen.queryByRole('button', { name: 'Help and shortcuts' })).not.toBeInTheDocument();
    for (const el of [accountBtn, searchBtn, themeBtn]) {
      expect(el).toHaveClass('min-h-[var(--control-sm)]');
    }
  });
});
