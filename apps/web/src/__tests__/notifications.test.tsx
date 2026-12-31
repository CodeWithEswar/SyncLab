import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import { loadWebConfig } from '../env';

let mockAuthState: {
  status: string;
  accessMode: 'anonymous' | 'authenticated' | 'guest';
  identity: {
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    provider: string;
    createdAt: string | null;
  } | null;
  getAccessToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
};

vi.mock('../features/auth/providers/AuthProvider', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../lib/supabase/client', () => ({
  getSupabaseBrowserClient: () => null,
}));

import { NotificationInboxPopover } from '../features/notifications/NotificationInboxPopover';
import NotificationsPage from '../features/notifications/NotificationsPage';
import type { NotificationDto } from '../features/notifications/notification-api';

const config = loadWebConfig({
  VITE_APP_NAME: 'SyncLab',
  VITE_API_BASE_URL: 'http://127.0.0.1:4000',
});

const SAMPLE_NOTIFICATIONS: NotificationDto[] = [
  {
    id: '00000000-0000-4000-8000-000000000011',
    recipientUserId: 'user-alice',
    sourceEventId: null,
    eventType: 'project.created',
    category: 'project',
    severity: 'info',
    workspaceId: 'ws-1',
    workspaceName: 'Alpha Lab',
    workspaceSlug: 'alpha-lab',
    workspaceAvatarConfig: null,
    projectId: 'proj-1',
    projectName: 'Core Sync',
    projectSlug: 'core-sync',
    actorId: 'user-bob',
    actorDisplayName: 'Bob Engineer',
    actorAvatarUrl: null,
    title: 'New project: Core Sync',
    message: 'Bob Engineer created a project in Alpha Lab.',
    resourceType: 'project',
    resourceId: 'proj-1',
    resourceAvailable: true,
    metadata: { workspaceName: 'Alpha Lab', projectName: 'Core Sync' },
    readAt: null,
    savedAt: null,
    doneAt: null,
    createdAt: new Date().toISOString(),
  },
  {
    id: '00000000-0000-4000-8000-000000000012',
    recipientUserId: 'user-alice',
    sourceEventId: null,
    eventType: 'member.role_changed',
    category: 'permissions',
    severity: 'attention',
    workspaceId: 'ws-1',
    workspaceName: 'Alpha Lab',
    workspaceSlug: 'alpha-lab',
    workspaceAvatarConfig: null,
    projectId: null,
    projectName: null,
    projectSlug: null,
    actorId: 'user-bob',
    actorDisplayName: 'Bob Engineer',
    actorAvatarUrl: null,
    title: 'Role changed in Alpha Lab',
    message: 'Bob Engineer changed a member role to admin.',
    resourceType: 'member',
    resourceId: 'user-alice',
    resourceAvailable: true,
    metadata: { workspaceName: 'Alpha Lab', toRole: 'admin' },
    readAt: new Date().toISOString(),
    savedAt: null,
    doneAt: null,
    createdAt: new Date(Date.now() - 86_400_000).toISOString(),
  },
];

function renderWithShell(
  ui: React.ReactElement,
  initialEntry = '/notifications',
  wrapMain = false,
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const outlet = <Outlet context={{ config }} />;
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider delayDuration={0}>
          <ToastProvider>
            <QueryClientProvider client={qc}>
              <MemoryRouter initialEntries={[initialEntry]}>
                <Routes>
                  <Route element={wrapMain ? <main>{outlet}</main> : outlet}>
                    <Route path="/notifications" element={ui} />
                    <Route path="/settings" element={<div>Settings Destination</div>} />
                    <Route path="/auth/sign-in" element={<div>Sign In Destination</div>} />
                    <Route path="/w/:slug/p/:proj" element={<div>Project Destination</div>} />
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

describe('Centralized Notification Inbox, Pending Dialog & Notification Center', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockAuthState = {
      status: 'authenticated',
      accessMode: 'authenticated',
      identity: {
        userId: 'user-alice',
        displayName: 'Alice Owner',
        avatarUrl: null,
        provider: 'google',
        createdAt: null,
      },
      getAccessToken: vi.fn().mockResolvedValue('alice-mock-token'),
      signOut: vi.fn().mockResolvedValue(undefined),
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hides unread badge and Review pending when unread count is zero, never auto-opens dialog', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/v1/notifications/counts')) {
          return new Response(
            JSON.stringify({
              unread: 0,
              inbox: 0,
              saved: 0,
              done: 0,
              byCategory: {
                workspace: 0,
                project: 0,
                membership: 0,
                invitation: 0,
                permissions: 0,
              },
              byWorkspace: [],
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ notifications: [], nextCursor: null, hasMore: false }),
          { status: 200 },
        );
      }),
    );

    renderWithShell(<NotificationInboxPopover config={config} />);
    const trigger = await screen.findByRole('button', { name: 'Notifications (no unread)' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(trigger);
    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Review pending/i })).toBeNull();
  });

  it('shows unread badge, opens popover without marking read, opens pending dialog explicitly, and closes when last unread cleared', async () => {
    const user = userEvent.setup();
    let items = SAMPLE_NOTIFICATIONS.map((n) => ({ ...n }));

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === 'POST' && url.endsWith('/read')) {
          const id = url.split('/').slice(-2)[0];
          items = items.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n));
          const updated = items.find((n) => n.id === id);
          return new Response(JSON.stringify({ notification: updated }), { status: 200 });
        }
        if (url.includes('/v1/notifications/counts')) {
          const unread = items.filter((n) => !n.readAt && !n.doneAt).length;
          return new Response(
            JSON.stringify({
              unread,
              inbox: items.length,
              saved: 0,
              done: 0,
              byCategory: {
                workspace: 0,
                project: unread,
                membership: 0,
                invitation: 0,
                permissions: 0,
              },
              byWorkspace: unread > 0 ? [{ workspaceId: 'ws-1', unreadCount: unread }] : [],
            }),
            { status: 200 },
          );
        }
        const isUnreadOnly = url.includes('view=unread');
        const list = isUnreadOnly ? items.filter((n) => !n.readAt && !n.doneAt) : items;
        return new Response(
          JSON.stringify({ notifications: list, nextCursor: null, hasMore: false }),
          { status: 200 },
        );
      }),
    );

    renderWithShell(<NotificationInboxPopover config={config} />);
    const trigger = await screen.findByRole('button', { name: 'Notifications (1 unread)' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(trigger);
    expect(await screen.findByText('New project: Core Sync')).toBeInTheDocument();
    // Opening popover must NOT automatically mark read.
    expect(screen.getByRole('button', { name: /Review pending/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Review pending/i }));
    const dialog = await screen.findByRole('dialog', { name: /Unread notifications/i });
    await user.click(
      within(dialog).getByRole('button', { name: 'Mark "New project: Core Sync" as read' }),
    );

    expect(
      await screen.findByRole('button', { name: 'Notifications (no unread)' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Unread notifications/i })).toBeNull();
  });

  it('renders Notification Center with views, resource avatars, bulk selection, empty states, and passes axe-core', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/v1/workspaces')) {
          return new Response(
            JSON.stringify({
              workspaces: [
                {
                  id: 'ws-1',
                  name: 'Alpha Lab',
                  slug: 'alpha-lab',
                  description: null,
                  type: 'team',
                  status: 'active',
                  avatarConfig: null,
                  role: 'owner',
                  memberCount: 2,
                  projectCount: 1,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/v1/notifications/counts')) {
          return new Response(
            JSON.stringify({
              unread: 1,
              inbox: 2,
              saved: 0,
              done: 0,
              byCategory: {
                workspace: 0,
                project: 1,
                membership: 0,
                invitation: 0,
                permissions: 0,
              },
              byWorkspace: [{ workspaceId: 'ws-1', unreadCount: 1 }],
            }),
            { status: 200 },
          );
        }
        if (url.includes('view=saved') || url.includes('view=done')) {
          return new Response(
            JSON.stringify({ notifications: [], nextCursor: null, hasMore: false }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ notifications: SAMPLE_NOTIFICATIONS, nextCursor: null, hasMore: false }),
          { status: 200 },
        );
      }),
    );

    const { container } = renderWithShell(<NotificationsPage config={config} />);
    expect(await screen.findByText('New project: Core Sync')).toBeInTheDocument();
    expect(screen.getByText('Role changed in Alpha Lab')).toBeInTheDocument();

    // Selecting a row reveals bulk toolbar.
    await user.click(screen.getByRole('checkbox', { name: 'Select "New project: Core Sync"' }));
    expect(await screen.findByText('1 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark done' })).toBeInTheDocument();

    const axeResults = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(axeResults.violations).toEqual([]);

    // Empty Saved state.
    const viewsNav = screen.getByRole('navigation', { name: 'Notification views' });
    await user.click(within(viewsNav).getByRole('button', { name: /^Saved$/i }));
    expect(await screen.findByText('No saved notifications')).toBeInTheDocument();
  });

  it('shows isolated guest empty state on /notifications', async () => {
    mockAuthState = {
      status: 'unauthenticated',
      accessMode: 'guest',
      identity: null,
      getAccessToken: vi.fn().mockResolvedValue(null),
      signOut: vi.fn().mockResolvedValue(undefined),
    };
    renderWithShell(<NotificationsPage config={config} />);
    expect(await screen.findByText('Sign in for cloud notifications')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
  });
});
