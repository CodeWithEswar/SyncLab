import { useQuery } from '@tanstack/react-query';
import { useNavigate, useOutletContext } from 'react-router';
import { Button, EmptyState, Icon, cn } from '@synclab/ui';
import { roleHasPermission, type WorkspaceRole, type WorkspaceType } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import {
  apiRequest,
  type AuditEventDto,
  type InvitationDto,
  type MemberDto,
  type ProjectDto,
  type WorkspaceSummaryDto,
} from './workspace-api';

export function useWorkspacesListQuery() {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['workspaces', identity?.userId ?? 'anon'],
    enabled: accessMode === 'authenticated' && Boolean(identity?.userId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ workspaces: WorkspaceSummaryDto[] }>(
        config.VITE_API_BASE_URL,
        '/v1/workspaces',
        token,
        { signal },
      );
      return res.workspaces;
    },
  });
}

export function useWorkspaceQuery(workspaceSlug: string | undefined) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['workspace', identity?.userId ?? 'anon', workspaceSlug ?? ''],
    enabled: accessMode === 'authenticated' && Boolean(identity?.userId) && Boolean(workspaceSlug),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ workspace: WorkspaceSummaryDto }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceSlug ?? '')}`,
        token,
        { signal },
      );
      return res.workspace;
    },
  });
}

export function useProjectsQuery(workspaceId: string | undefined) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['projects', identity?.userId ?? 'anon', workspaceId ?? ''],
    enabled: accessMode === 'authenticated' && Boolean(identity?.userId) && Boolean(workspaceId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ projects: ProjectDto[] }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/projects`,
        token,
        { signal },
      );
      return res.projects;
    },
  });
}

export function useProjectQuery(workspaceId: string | undefined, projectSlug: string | undefined) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['project', identity?.userId ?? 'anon', workspaceId ?? '', projectSlug ?? ''],
    enabled:
      accessMode === 'authenticated' &&
      Boolean(identity?.userId) &&
      Boolean(workspaceId) &&
      Boolean(projectSlug),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ project: ProjectDto }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/projects/${encodeURIComponent(projectSlug ?? '')}`,
        token,
        { signal },
      );
      return res.project;
    },
  });
}

export function useMembersQuery(workspaceId: string | undefined) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['members', identity?.userId ?? 'anon', workspaceId ?? ''],
    enabled: accessMode === 'authenticated' && Boolean(identity?.userId) && Boolean(workspaceId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ members: MemberDto[] }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/members`,
        token,
        { signal },
      );
      return res.members;
    },
  });
}

export function useInvitationsQuery(workspaceId: string | undefined, enabled: boolean) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['invitations', identity?.userId ?? 'anon', workspaceId ?? ''],
    enabled:
      enabled &&
      accessMode === 'authenticated' &&
      Boolean(identity?.userId) &&
      Boolean(workspaceId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ invitations: InvitationDto[] }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/invitations`,
        token,
        { signal },
      );
      return res.invitations;
    },
  });
}

export function useAuditEventsQuery(workspaceId: string | undefined, enabled: boolean) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['audit-events', identity?.userId ?? 'anon', workspaceId ?? ''],
    enabled:
      enabled &&
      accessMode === 'authenticated' &&
      Boolean(identity?.userId) &&
      Boolean(workspaceId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ events: AuditEventDto[] }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/audit-events`,
        token,
        { signal },
      );
      return res.events;
    },
  });
}

export type WorkspaceSubnavTab =
  'overview' | 'projects' | 'members' | 'invitations' | 'activity' | 'settings';

export function WorkspaceSubnav({
  workspaceSlug,
  role,
  workspaceType,
  active,
}: {
  readonly workspaceSlug: string;
  readonly role: WorkspaceRole;
  readonly workspaceType: WorkspaceType;
  readonly active: WorkspaceSubnavTab;
}) {
  const navigate = useNavigate();
  const base = `/w/${encodeURIComponent(workspaceSlug)}`;

  const items: readonly {
    id: WorkspaceSubnavTab;
    label: string;
    path: string;
    show: boolean;
  }[] = [
    { id: 'overview', label: 'Overview', path: base, show: true },
    { id: 'projects', label: 'Projects', path: `${base}/projects`, show: true },
    { id: 'members', label: 'Members', path: `${base}/members`, show: true },
    {
      id: 'invitations',
      label: 'Invitations',
      path: `${base}/invitations`,
      show: workspaceType === 'team' && roleHasPermission(role, 'invitation:read'),
    },
    {
      id: 'activity',
      label: 'Activity',
      path: `${base}/activity`,
      show: roleHasPermission(role, 'audit:read'),
    },
    { id: 'settings', label: 'Settings', path: `${base}/settings`, show: true },
  ];

  return (
    <nav
      aria-label="Workspace navigation"
      className="flex max-w-full items-center gap-1 overflow-x-auto"
    >
      {items
        .filter((item) => item.show)
        .map((item) => {
          const isActive = item.id === active;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => void navigate(item.path)}
              className={cn(
                'inline-flex h-8 shrink-0 items-center rounded-[var(--radius-xs)] px-3 text-[0.8125rem] font-medium whitespace-nowrap transition-colors',
                'focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]',
                isActive
                  ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                  : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
              )}
            >
              {item.label}
            </button>
          );
        })}
    </nav>
  );
}

export function WorkspaceAuthRequiredView({ title }: { readonly title: string }) {
  const navigate = useNavigate();
  return (
    <PageLayout variant="wide">
      <PageHeader title={title} description="Sign in to access multi-tenant SyncLab workspaces." />
      <EmptyState
        titleAs="h2"
        icon="shield"
        title="Authentication required"
        description="Guest sessions are isolated locally and cannot access cloud workspaces."
        primaryAction={
          <Button
            size="sm"
            onClick={() => void navigate('/auth/sign-in')}
            leadingIcon={<Icon name="shield" size={14} />}
          >
            Sign in with Google
          </Button>
        }
      />
    </PageLayout>
  );
}
