import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SDK_VERSION } from '@synclab/sdk';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import type { ApiHealthOutcome } from '../hooks/useApiHealth';
import type { ShellOutletContext } from '../layouts/application-shell/ApplicationShell';
import OverviewPage from '../routes/overview/OverviewPage';

const TEST_CONFIG = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'https://very-long-api-endpoint.example.com/v1/sync-gateway',
});

function mockReadyResponse(status: 'ready' | 'not_ready' = 'ready') {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        status,
        service: 'synclab-api',
        version: '0.1.0',
        timestamp: '2026-12-30T19:00:00.000Z',
        checks: {
          runtime: { status: 'ready', required: true, detail: 'HTTP runtime initialized.' },
          auth: {
            status: 'ready',
            required: false,
            detail: 'Supabase Auth token verifier configured.',
          },
          database: {
            status: 'ready',
            required: false,
            detail: 'User-scoped Supabase profile repository initialized (connection unverified).',
          },
          postgres: {
            status: 'not_configured',
            required: false,
            detail: 'DATABASE_URL is not configured.',
          },
        },
      }),
      { status: status === 'ready' ? 200 : 503, headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

function renderOverview(
  apiState: ShellOutletContext['apiHealth']['state'] = 'unreachable',
  onCheck: () => Promise<ApiHealthOutcome | null> = vi.fn(async () => ({
    state: 'unreachable' as const,
    version: null,
  })),
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const outletContext: ShellOutletContext = {
    config: TEST_CONFIG,
    apiHealth: {
      state: apiState,
      version: apiState === 'reachable' ? '0.1.0-alpha.1' : null,
      checkedAt: null,
      check: onCheck,
    },
    openCommandPalette: vi.fn(),
    openShortcutsDialog: vi.fn(),
    openCreateWorkspaceDialog: vi.fn(),
  };

  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <ToastProvider>
              <AuthProvider config={TEST_CONFIG} clientOverride={null}>
                <MemoryRouter initialEntries={['/overview']}>
                  <Routes>
                    <Route element={<Outlet context={outletContext} />}>
                      <Route path="/overview" element={<OverviewPage />} />
                    </Route>
                  </Routes>
                </MemoryRouter>
              </AuthProvider>
            </ToastProvider>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe('OverviewPage operational dashboard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders pure operational state without duplicate navigation & passes axe-core', async () => {
    const user = userEvent.setup();
    mockReadyResponse('ready');

    const onCheck = vi.fn(async () => ({
      state: 'reachable' as const,
      version: '0.1.0',
    }));
    const { container } = renderOverview('unreachable', onCheck);

    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(screen.getAllByText(SDK_VERSION).length).toBeGreaterThanOrEqual(1);

    // Zero duplicate navigation directories or buttons (sidebar owns navigation)
    expect(screen.queryByRole('button', { name: 'Landing' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Preferences' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Recruiter Tour' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: 'Quick access' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: 'Engineering studios' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: 'Developer tools' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: 'Resources' })).toBeNull();
    expect(container.querySelectorAll('a[href]')).toHaveLength(0);

    // Operational alert shown when API is unreachable
    expect(screen.getByRole('alert')).toHaveTextContent('Backend API unreachable');

    // Real /ready dependency states distinguish configured-but-unverified from live ready
    await waitFor(() => {
      expect(screen.getByText('Configured (unverified)')).toBeInTheDocument();
    });
    expect(screen.getByText('3/4')).toBeInTheDocument();
    expect(screen.getByText('Not configured')).toBeInTheDocument();

    // Honest simulation scopes (zero fabricated counts)
    expect(screen.getByText('Not evaluated')).toBeInTheDocument();
    expect(screen.getAllByText('In-studio session')).toHaveLength(3);

    // Recheck API fires health check and shows success toast
    await user.click(screen.getByRole('button', { name: 'Recheck API' }));
    expect(onCheck).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('API is reachable')).toBeInTheDocument();
    expect(screen.getByText(`${TEST_CONFIG.VITE_API_BASE_URL} (v0.1.0)`)).toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it('hides operational alerts when API and dependencies are healthy', async () => {
    mockReadyResponse('ready');
    renderOverview('reachable');

    await waitFor(() => {
      expect(screen.getByText('Configured (unverified)')).toBeInTheDocument();
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows animated loader state while checking and updates toast on failure', async () => {
    const user = userEvent.setup();
    mockReadyResponse('ready');
    let resolveCheck!: (outcome: ApiHealthOutcome) => void;
    const onCheck = vi.fn(
      () =>
        new Promise<ApiHealthOutcome>((resolve) => {
          resolveCheck = resolve;
        }),
    );
    renderOverview('unreachable', onCheck);

    await waitFor(() => {
      expect(screen.getByText('Configured (unverified)')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Recheck API' }));

    const busyBtn = screen.getByRole('button', { name: 'Checking API…' });
    expect(busyBtn).toBeDisabled();
    expect(busyBtn).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('Checking API health…')).toBeInTheDocument();

    resolveCheck({ state: 'unreachable', version: null });
    expect(await screen.findByText('API is unreachable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recheck API' })).toBeEnabled();
  });
});
