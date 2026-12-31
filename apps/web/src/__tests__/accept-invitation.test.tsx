import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { loadWebConfig } from '../env';

const mockSignOut = vi.fn().mockResolvedValue(undefined);
let mockAuthState: {
  status: string;
  accessMode: 'anonymous' | 'authenticated' | 'guest';
  identity: {
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    provider: string;
  } | null;
  getAccessToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
};

vi.mock('../features/auth/providers/AuthProvider', () => ({
  useAuth: () => mockAuthState,
}));

import AcceptInvitationPage from '../features/invitations/AcceptInvitationPage';
import {
  readInvitationContinuation,
  saveInvitationContinuation,
} from '../features/invitations/invitation-continuation';

const testConfig = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://localhost:4000',
});

const SUMMARY = {
  status: 'pending',
  role: 'editor',
  expiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString(),
  emailMasked: 'b***b@example.test',
  workspace: {
    id: '00000000-0000-4000-8000-0000000000aa',
    name: 'Alpha Lab',
    slug: 'alpha-lab',
    type: 'team',
    status: 'active',
    avatarConfig: { palette: 'teal', geometry: 'orbit', variation: 0 },
  },
  inviter: {
    displayName: 'Alice Owner',
    avatarUrl: null,
  },
};

function renderAccept(initialUrl: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <ToastProvider>
            <QueryClientProvider client={qc}>
              <MemoryRouter initialEntries={[initialUrl]}>
                <Routes>
                  <Route path="/" element={<div>Public Landing Destination</div>} />
                  <Route
                    path="/invite/:token"
                    element={<AcceptInvitationPage config={testConfig} />}
                  />
                  <Route
                    path="/invitations/accept"
                    element={<AcceptInvitationPage config={testConfig} />}
                  />
                  <Route path="/auth/sign-in" element={<div>Sign In Destination</div>} />
                  <Route path="/w/:slug" element={<div>Workspace Overview Destination</div>} />
                </Routes>
              </MemoryRouter>
            </QueryClientProvider>
          </ToastProvider>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>,
  );
}

describe('AcceptInvitationPage (public onboarding, dismissal & smart redirects)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
    mockSignOut.mockClear();
    mockAuthState = {
      status: 'unauthenticated',
      accessMode: 'anonymous',
      identity: null,
      getAccessToken: vi.fn().mockResolvedValue(null),
      signOut: mockSignOut,
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('displays workspace & inviter identity publicly, does not save continuation on load, saves on Join, and passes axe-core', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ invitation: SUMMARY }), { status: 200 })),
    );

    const { container } = renderAccept('/invite/secure-token-abcdef1234567890');
    expect(
      await screen.findByRole('heading', { name: /You're invited to join Alpha Lab/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Alice Owner')).toBeInTheDocument();
    expect(screen.getByText('b***b@example.test')).toBeInTheDocument();
    expect(screen.getByText('Editor')).toBeInTheDocument();
    expect(readInvitationContinuation()).toBeNull();

    const axeResults = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(axeResults.violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Continue to join' }));
    expect(await screen.findByText('Sign In Destination')).toBeInTheDocument();
    expect(readInvitationContinuation()).toMatchObject({
      token: 'secure-token-abcdef1234567890',
      action: 'accept',
      workspaceName: 'Alpha Lab',
    });
  });

  it('lets signed-out recipient open Dismiss dialog, cancel back, or dismiss without login redirect or API mutation', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL) =>
        new Response(JSON.stringify({ invitation: SUMMARY }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    // Seed a stale Join continuation to ensure dismissal clears it.
    saveInvitationContinuation({
      token: 'stale-token-123456',
      action: 'accept',
      workspaceName: 'Alpha Lab',
    });

    window.history.replaceState({}, '', '/invite/public-dismiss-token-123456');
    renderAccept('/invite/public-dismiss-token-123456');

    const declineBtn = await screen.findByRole('button', { name: 'Decline invitation' });
    expect(declineBtn).toHaveAttribute('type', 'button');

    await user.click(declineBtn);
    const dialog = await screen.findByRole('dialog', { name: 'Dismiss invitation?' });
    const d = within(dialog);
    expect(d.getByText(/does not permanently invalidate it/i)).toBeInTheDocument();
    expect(d.getByText('Alpha Lab')).toBeInTheDocument();

    // Cancel returns cleanly to original invitation details.
    await user.click(d.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Dismiss invitation?' })).toBeNull(),
    );
    expect(
      screen.getByRole('heading', { name: /You're invited to join Alpha Lab/i }),
    ).toBeInTheDocument();

    // Confirm dismissal never redirects to sign-in and calls zero protected endpoints.
    await user.click(screen.getByRole('button', { name: 'Decline invitation' }));
    const confirmDialog = await screen.findByRole('dialog', { name: 'Dismiss invitation?' });
    await user.click(within(confirmDialog).getByRole('button', { name: 'Dismiss invitation' }));

    expect(
      await screen.findByRole('heading', { name: 'Invitation dismissed.' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/You can reopen the invitation before it expires\./i),
    ).toBeInTheDocument();
    expect(screen.queryByText('Sign In Destination')).toBeNull();
    expect(readInvitationContinuation()).toBeNull();
    expect(window.location.search).toBe('?state=dismissed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/v1/invitations/summary');

    await user.click(screen.getByRole('button', { name: 'Return to SyncLab' }));
    expect(await screen.findByText('Public Landing Destination')).toBeInTheDocument();
  });

  it('redirects to sign-in with decline continuation only when user explicitly clicks Sign in to decline permanently', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (_input: RequestInfo | URL) =>
          new Response(JSON.stringify({ invitation: SUMMARY }), { status: 200 }),
      ),
    );

    renderAccept('/invite/explicit-decline-signin-token');
    await user.click(await screen.findByRole('button', { name: 'Decline invitation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Dismiss invitation?' });
    expect(readInvitationContinuation()).toBeNull();

    await user.click(
      within(dialog).getByRole('button', { name: 'Sign in to decline permanently' }),
    );
    expect(await screen.findByText('Sign In Destination')).toBeInTheDocument();
    expect(readInvitationContinuation()).toMatchObject({
      token: 'explicit-decline-signin-token',
      action: 'decline',
      workspaceName: 'Alpha Lab',
    });
  });

  it('keeps expired-session dismissal public and preserves dismissed view on refresh', async () => {
    const user = userEvent.setup();
    mockAuthState = {
      status: 'session-expired',
      accessMode: 'anonymous',
      identity: null,
      getAccessToken: vi.fn().mockResolvedValue(null),
      signOut: mockSignOut,
    };

    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL) =>
        new Response(JSON.stringify({ invitation: SUMMARY }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderAccept('/invite/expired-session-token-123456');
    await user.click(await screen.findByRole('button', { name: 'Decline invitation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Dismiss invitation?' });
    await user.click(within(dialog).getByRole('button', { name: 'Dismiss invitation' }));
    expect(
      await screen.findByRole('heading', { name: 'Invitation dismissed.' }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Simulate page refresh on /invitations/accept?state=dismissed
    renderAccept('/invitations/accept?state=dismissed');
    expect(
      (await screen.findAllByRole('heading', { name: 'Invitation dismissed.' })).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('accepts as matching authenticated user and redirects to workspace slug', async () => {
    const user = userEvent.setup();
    mockAuthState = {
      status: 'authenticated',
      accessMode: 'authenticated',
      identity: {
        userId: 'bob-id',
        displayName: 'Bob Engineer',
        avatarUrl: null,
        provider: 'google',
      },
      getAccessToken: vi.fn().mockResolvedValue('bob-token'),
      signOut: mockSignOut,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/v1/invitations/summary')) {
          return new Response(JSON.stringify({ invitation: SUMMARY }), { status: 200 });
        }
        if (init?.method === 'POST' && url.endsWith('/v1/invitations/accept')) {
          return new Response(JSON.stringify({ workspaceId: 'ws-1', workspaceSlug: 'alpha-lab' }), {
            status: 200,
          });
        }
        return new Response('{}', { status: 404 });
      }),
    );

    window.history.replaceState({}, '', '/invitations/accept?token=valid-token-1234567890');
    renderAccept('/invitations/accept?token=valid-token-1234567890');
    expect(await screen.findByRole('button', { name: 'Join workspace' })).toBeInTheDocument();
    expect(window.location.search).toBe('');

    await user.click(screen.getByRole('button', { name: 'Join workspace' }));
    expect(await screen.findByText('Workspace Overview Destination')).toBeInTheDocument();
    expect(readInvitationContinuation()).toBeNull();
  });

  it('permanently declines for verified authenticated recipient and navigates to public landing', async () => {
    const user = userEvent.setup();
    mockAuthState = {
      status: 'authenticated',
      accessMode: 'authenticated',
      identity: {
        userId: 'bob-id',
        displayName: 'Bob Engineer',
        avatarUrl: null,
        provider: 'google',
      },
      getAccessToken: vi.fn().mockResolvedValue('bob-token'),
      signOut: mockSignOut,
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/v1/invitations/summary')) {
        return new Response(JSON.stringify({ invitation: SUMMARY }), { status: 200 });
      }
      if (init?.method === 'POST' && url.endsWith('/v1/invitations/decline')) {
        return new Response(JSON.stringify({ ok: true, workspaceName: 'Alpha Lab' }), {
          status: 200,
        });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAccept('/invite/decline-token-1234567890');
    await user.click(await screen.findByRole('button', { name: 'Decline invitation' }));
    const confirmDialog = await screen.findByRole('dialog', { name: 'Decline invitation?' });
    await user.click(within(confirmDialog).getByRole('button', { name: 'Decline invitation' }));
    expect(
      await screen.findByRole('heading', { name: 'Invitation declined.' }),
    ).toBeInTheDocument();
    expect(window.location.search).toBe('?state=declined');

    await user.click(screen.getByRole('button', { name: 'Return to SyncLab' }));
    expect(await screen.findByText('Public Landing Destination')).toBeInTheDocument();
  });

  it('allows wrong authenticated account to dismiss without switching accounts', async () => {
    const user = userEvent.setup();
    mockAuthState = {
      status: 'authenticated',
      accessMode: 'authenticated',
      identity: {
        userId: 'carol-id',
        displayName: 'Carol Other',
        avatarUrl: null,
        provider: 'google',
      },
      getAccessToken: vi.fn().mockResolvedValue('carol-token'),
      signOut: mockSignOut,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/v1/invitations/summary')) {
          return new Response(JSON.stringify({ invitation: SUMMARY }), { status: 200 });
        }
        if (init?.method === 'POST' && url.endsWith('/v1/invitations/decline')) {
          return new Response(JSON.stringify({ error: { code: 'INVITATION_IDENTITY_MISMATCH' } }), {
            status: 403,
          });
        }
        return new Response('{}', { status: 404 });
      }),
    );

    renderAccept('/invite/mismatch-token-1234567890');
    await user.click(await screen.findByRole('button', { name: 'Decline invitation' }));
    const confirmDialog = await screen.findByRole('dialog', { name: 'Decline invitation?' });
    await user.click(within(confirmDialog).getByRole('button', { name: 'Decline invitation' }));

    expect(await screen.findByRole('heading', { name: 'Wrong account' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss invitation' }));
    expect(
      await screen.findByRole('heading', { name: 'Invitation dismissed.' }),
    ).toBeInTheDocument();
    expect(mockSignOut).not.toHaveBeenCalled();
  });
});
