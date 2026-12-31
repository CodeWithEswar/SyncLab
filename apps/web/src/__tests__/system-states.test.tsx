import { apiRequest, retryDeadline } from '../features/workspaces/workspace-api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import {
  ThemeSwitcher,
  SystemState,
  MotionProvider,
  ThemeProvider,
  ToastProvider,
  TooltipProvider,
} from '@synclab/ui';
import { createTestRouter } from '../app/router/createAppRouter';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { PanelErrorBoundary } from '../components/PanelErrorBoundary';
import { loadWebConfig } from '../env';
import { AuthProvider } from '../features/auth/providers/AuthProvider';
import RouteErrorPage from '../routes/error/RouteErrorPage';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

function renderWithRouter(initialEntries: string[]) {
  const router = createTestRouter(testConfig, initialEntries);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

function ThrowingWidget(): never {
  throw new Error('Widget boom');
}

describe('@synclab/web Phase 40-R5 System States & Recovery', () => {
  it('resolves the public runtime exports used by the shell', () => {
    expect(typeof ThemeSwitcher).toBe('function');
    expect(typeof SystemState).toBe('function');
  });
  it('renders the redesigned 404 Not Found state inside ApplicationShell', async () => {
    renderWithRouter(['/does-not-exist-40r5']);
    expect(await screen.findByText('Lost in the network')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Back to overview/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go back/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Search SyncLab/i })).toBeInTheDocument();
    expect(screen.getByText(/\/does-not-exist-40r5/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Search SyncLab' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('renders the redesigned 403 Forbidden state with workspace actions', async () => {
    renderWithRouter(['/access-denied']);
    expect(await screen.findByText('Access restricted')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Back to workspace/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Switch workspace/i })).toBeInTheDocument();
  });

  it('renders RouteErrorPage with neutral diagnostics and chunk reload detection', async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          path: '/boom',
          element: <ThrowingWidget />,
          errorElement: <RouteErrorPage />,
        },
      ],
      { initialEntries: ['/boom'] },
    );

    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(
        <ThemeProvider defaultMode="dark">
          <MotionProvider>
            <TooltipProvider>
              <ToastProvider>
                <RouterProvider router={router} />
              </ToastProvider>
            </TooltipProvider>
          </MotionProvider>
        </ThemeProvider>,
      );

      expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Technical details/i }));
      expect(await screen.findByText('Sanitized diagnostics')).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });

  it('isolates widget failures with PanelErrorBoundary and supports root emergency fallback', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      render(
        <ThemeProvider defaultMode="dark">
          <PanelErrorBoundary title="Metrics panel unavailable">
            <ThrowingWidget />
          </PanelErrorBoundary>
        </ThemeProvider>,
      );
      expect(screen.getByText('Metrics panel unavailable')).toBeInTheDocument();

      render(
        <ErrorBoundary>
          <ThrowingWidget />
        </ErrorBoundary>,
      );
      expect(screen.getByText('APPLICATION_ERROR')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('Safe operational recovery', () => {
  it('respects delta and date Retry-After without displaying arbitrary server errors', async () => {
    const now = Date.UTC(2026, 0, 1);
    expect(retryDeadline('30', now)).toBe(now + 30000);
    expect(retryDeadline(new Date(now + 5000).toUTCString(), now)).toBe(now + 5000);
    expect(retryDeadline('bad', now)).toBeUndefined();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ error: { code: 'RATE_LIMIT', message: 'sensitive payload' } }),
            { status: 429, headers: { 'Retry-After': '5' } },
          ),
        ),
    );
    try {
      await expect(apiRequest('http://localhost', '/test', 'fixture')).rejects.toMatchObject({
        status: 429,
        code: 'RATE_LIMIT',
        message: 'Request could not be completed.',
        retryAt: expect.any(Number),
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('restores a project URL through sign-in without rendering the private studio', async () => {
    renderWithRouter(['/w/fixture/p/demo/devices']);
    expect(await screen.findByText(/Sign in to access/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Device Studio' })).not.toBeInTheDocument();
  });
  it('does not disclose module URLs or tokens and presents a reload on lazy failure', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          path: '/private/:id',
          loader: () => {
            throw new Error(
              'Failed to fetch dynamically imported module: file:///private/secret.js?token=canary',
            );
          },
          errorElement: <RouteErrorPage />,
        },
      ],
      { initialEntries: ['/private/canary'] },
    );
    try {
      render(
        <ThemeProvider>
          <RouterProvider router={router} />
        </ThemeProvider>,
      );
      expect(await screen.findByRole('button', { name: 'Reload page' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Technical details/ }));
      expect(document.body.textContent).not.toMatch(/canary|secret\.js/);
    } finally {
      spy.mockRestore();
    }
  });
});
