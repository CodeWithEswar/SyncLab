import { useQuery } from '@tanstack/react-query';
import { useNavigate, useOutletContext } from 'react-router';
import { Badge, Button, Card, Icon, cn } from '@synclab/ui';
import {
  roleHasPermission,
  type AuditEventCategory,
  type AuditEventOutcome,
  type WorkspaceRole,
  type WorkspaceType,
} from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import {
  apiRequest,
  type AuditEventDto,
  type AuditEventsPageDto,
  type InvitationDto,
  type MemberDto,
  type MemberPermissionsDto,
  type ProjectDto,
  type ProjectSummaryDto,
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

export function useProjectSummaryQuery(
  workspaceId: string | undefined,
  projectId: string | undefined,
) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['project-summary', identity?.userId ?? 'anon', workspaceId ?? '', projectId ?? ''],
    enabled:
      accessMode === 'authenticated' &&
      Boolean(identity?.userId) &&
      Boolean(workspaceId) &&
      Boolean(projectId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ summary: ProjectSummaryDto }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/projects/${encodeURIComponent(projectId ?? '')}/summary`,
        token,
        { signal },
      );
      return res.summary;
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

export function useMemberPermissionsQuery(
  workspaceId: string | undefined,
  memberId: string | undefined,
  enabled: boolean,
) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['member-permissions', identity?.userId ?? 'anon', workspaceId ?? '', memberId ?? ''],
    enabled:
      enabled &&
      accessMode === 'authenticated' &&
      Boolean(identity?.userId) &&
      Boolean(workspaceId) &&
      Boolean(memberId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      return apiRequest<MemberPermissionsDto>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/members/${encodeURIComponent(memberId ?? '')}/permissions`,
        token,
        { signal },
      );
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

export interface AuditQueryOptions {
  readonly limit?: number;
  readonly cursor?: string | null;
  readonly category?: AuditEventCategory;
  readonly outcome?: AuditEventOutcome;
  readonly resourceType?: string;
}

function buildAuditQueryString(options: AuditQueryOptions): string {
  const params = new URLSearchParams();
  if (options.limit) params.set('limit', String(options.limit));
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.category) params.set('category', options.category);
  if (options.outcome) params.set('outcome', options.outcome);
  if (options.resourceType) params.set('resourceType', options.resourceType);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useAuditEventsQuery(workspaceId: string | undefined, enabled: boolean, limit = 5) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: ['audit-events', identity?.userId ?? 'anon', workspaceId ?? '', limit],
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
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/audit-events${buildAuditQueryString({ limit })}`,
        token,
        { signal },
      );
      return res.events;
    },
  });
}

export function useAuditEventsPageQuery(
  workspaceId: string | undefined,
  enabled: boolean,
  options: AuditQueryOptions,
) {
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  return useQuery({
    queryKey: [
      'audit-events',
      identity?.userId ?? 'anon',
      workspaceId ?? '',
      'page',
      options.limit ?? 20,
      options.cursor ?? '',
      options.category ?? '',
      options.outcome ?? '',
      options.resourceType ?? '',
    ],
    enabled:
      enabled &&
      accessMode === 'authenticated' &&
      Boolean(identity?.userId) &&
      Boolean(workspaceId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<Partial<AuditEventsPageDto> & { events: AuditEventDto[] }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspaceId ?? '')}/audit-events${buildAuditQueryString(options)}`,
        token,
        { signal },
      );
      return {
        events: res.events,
        nextCursor: res.nextCursor ?? null,
        hasMore: Boolean(res.hasMore),
      };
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
      className="flex max-w-full items-center gap-1 overflow-x-auto overscroll-x-contain"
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
                'inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full px-3.5 text-[0.8125rem] font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)]',
                'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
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

export function WorkspaceAuthRequiredCard({
  returnTo,
}: {
  readonly returnTo?: string | undefined;
}) {
  const navigate = useNavigate();
  const { accessMode } = useAuth();
  const isGuest = accessMode === 'guest';
  const signInTarget = returnTo
    ? `/auth/sign-in?returnTo=${encodeURIComponent(returnTo)}`
    : '/auth/sign-in';

  return (
    <div className="flex min-h-[min(52vh,26rem)] w-full items-center justify-center py-6">
      <Card
        role="region"
        aria-label="Authentication required"
        className="relative w-full max-w-md overflow-hidden p-6 text-center sm:p-8"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle, color-mix(in srgb, var(--foreground) 18%, transparent) 1px, transparent 1px)',
            backgroundSize: '12px 12px',
            maskImage:
              'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.4) 34%, transparent 72%)',
            WebkitMaskImage:
              'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.4) 34%, transparent 72%)',
          }}
        />
        <div className="relative z-10 flex flex-col items-center gap-5">
          <span className="grid size-12 shrink-0 place-items-center rounded-[var(--radius-icon-button)] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground)]">
            <Icon name="shield" size={20} />
          </span>
          <div className="flex flex-col items-center gap-2">
            <Badge
              tone={isGuest ? 'warning' : 'neutral'}
              size="compact"
              className="shrink-0 bg-[var(--sidebar)]"
            >
              {isGuest ? 'Guest mode' : 'Local only'}
            </Badge>
            <h2 className="text-lg font-bold tracking-[-0.02em] text-[var(--foreground)]">
              Authentication required
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-[var(--foreground-muted)] text-balance">
              Guest sessions are isolated locally and cannot access cloud workspaces.
            </p>
          </div>
          <Button
            onClick={() => void navigate(signInTarget)}
            leadingIcon={<Icon name="signIn" size={16} />}
            trailingIcon={<Icon name="arrowRight" size={16} />}
            className="mt-1 w-full sm:w-auto sm:min-w-[14rem]"
          >
            Sign in with Google
          </Button>
        </div>
      </Card>
    </div>
  );
}

export function WorkspaceAuthRequiredView({ title }: { readonly title: string }) {
  return (
    <PageLayout variant="wide">
      <PageHeader title={title} description="Sign in to access multi-tenant SyncLab workspaces." />
      <WorkspaceAuthRequiredCard />
    </PageLayout>
  );
}
