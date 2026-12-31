import { StrictMode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ThemeProvider, TooltipProvider } from '@synclab/ui';
import type * as EnvModule from '../env';
import { loadWebConfig } from '../env';
import AuthCallbackPage from '../features/auth/pages/AuthCallbackPage';
import SignInPage from '../features/auth/pages/SignInPage';
import { AuthProvider } from '../features/auth/providers/AuthProvider';

const fake = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUser: vi.fn(),
  onAuthStateChange: vi.fn<
    (fn: (event: string, value: ReturnType<typeof session> | null) => void) => {
      data: { subscription: { unsubscribe: () => void } };
    }
  >(),
  signInWithOAuth: vi.fn(),
  unsubscribe: vi.fn(),
}));
vi.mock('../lib/supabase/client', () => ({ getSupabaseBrowserClient: () => ({ auth: fake }) }));
vi.mock('../env', async (importOriginal) => ({
  ...(await importOriginal<typeof EnvModule>()),
  isWebSupabaseConfigured: () => true,
}));

const config = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
  VITE_APP_URL: window.location.origin,
});
const session = (id: string) => ({
  user: { id, created_at: '2026-01-01', user_metadata: {}, app_metadata: { provider: 'google' } },
});
function setup(url = '/auth/sign-in') {
  window.history.replaceState({}, '', url);
  const router = createMemoryRouter(
    [
      { path: '/auth/sign-in', element: <SignInPage /> },
      { path: '/auth/callback', element: <AuthCallbackPage /> },
      { path: '*', element: <p>Destination</p> },
    ],
    { initialEntries: [url] },
  );
  const changed = vi.fn();
  const view = render(
    <StrictMode>
      <ThemeProvider>
        <TooltipProvider>
          <AuthProvider config={config} onIdentityChange={changed}>
            <RouterProvider router={router} />
          </AuthProvider>
        </TooltipProvider>
      </ThemeProvider>
    </StrictMode>,
  );
  return { ...view, router, changed };
}

describe('Authentication experience with simulated provider responses', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.sessionStorage.clear();
    fake.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: fake.unsubscribe } },
    });
    fake.getSession.mockResolvedValue({ data: { session: null }, error: null });
  });
  afterEach(() => {
    window.history.replaceState({}, '', '/');
    window.sessionStorage.clear();
  });

  it('sends one Google request, locks both controls, and safely recovers from rejection', async () => {
    let rejectProvider: () => void = () => {
      throw new Error('Missing provider call');
    };
    fake.signInWithOAuth.mockReturnValue(
      new Promise((resolve) => {
        rejectProvider = () => resolve({ error: { message: 'private-provider-value' } });
      }),
    );
    const user = userEvent.setup();
    setup('/auth/sign-in?returnTo=%2Fsettings');
    const google = await screen.findByRole('button', { name: 'Continue with Google' });
    await user.dblClick(google);
    expect(fake.signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(fake.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + '/auth/callback',
        scopes: 'openid email profile',
      },
    });
    expect(screen.getByRole('button', { name: 'Connecting to Google…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue as guest' })).toBeDisabled();
    await act(async () => rejectProvider());
    expect(await screen.findByText('Sign-in unavailable')).toBeInTheDocument();
    expect(google).toBeEnabled();
    expect(document.body.textContent).not.toContain('private-provider-value');
  });

  it('restores a verified session and clears identity-scoped state through the provider hook', async () => {
    fake.getSession.mockResolvedValue({ data: { session: session('a') } });
    fake.getUser.mockResolvedValue({ data: session('a') });
    const { changed, router, unmount } = setup('/auth/sign-in?returnTo=%2Fsettings');
    await screen.findByText('Destination');
    expect(router.state.location.pathname).toBe('/settings');
    expect(fake.getUser).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith('a');
    const notify = fake.onAuthStateChange.mock.calls.at(-1)?.[0];
    if (!notify) throw new Error('Missing auth state subscription');
    act(() => notify('SIGNED_IN', session('b')));
    expect(changed).toHaveBeenLastCalledWith('b');
    act(() => notify('SIGNED_OUT', null));
    expect(changed).toHaveBeenLastCalledWith(null);
    unmount();
    expect(fake.unsubscribe).toHaveBeenCalledTimes(fake.onAuthStateChange.mock.calls.length);
  });
  it('never treats a mismatched session identity as successful', async () => {
    fake.getSession.mockResolvedValue({ data: { session: session('a') } });
    fake.getUser.mockResolvedValue({ data: session('b') });
    setup();
    expect(
      await screen.findByText('Unable to verify your session. Please sign in again.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Destination')).not.toBeInTheDocument();
  });
  it('consumes one validated destination after restoration and scrubs the callback', async () => {
    window.sessionStorage.setItem('synclab-auth-return-to', '/settings?tab=general');
    fake.getSession.mockResolvedValue({ data: { session: session('a') } });
    fake.getUser.mockResolvedValue({ data: session('a') });
    const { router } = setup('/auth/callback?code=fixture&state=fixture');
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'));
    expect(router.state.location.search).toBe('?tab=general');
    expect(window.location.search).toBe('');
    expect(window.sessionStorage.getItem('synclab-auth-return-to')).toBeNull();
  });
  it('handles expired callbacks without exposing the query or fragment', async () => {
    setup('/auth/callback?error=otp_expired&error_description=secret#access_token=private');
    expect(await screen.findByRole('heading', { name: 'Sign-in interrupted' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/secret|access_token/);
    expect(window.location.hash + window.location.search).toBe('');
  });
});
