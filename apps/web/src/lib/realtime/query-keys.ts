import type { AuditEventCategory, AuditEventOutcome } from '@synclab/permissions';

/**
 * Centralized, collision-free TanStack Query key factory scoped strictly by
 * user identity, workspace, project, and entity (`RT-04`).
 *
 * Preserves existing key tuple layouts so incremental adoption across hooks
 * and components stays backwards-compatible with zero cache fragmentation.
 */
export interface AuditPageKeyOptions {
  readonly limit?: number;
  readonly cursor?: string | null;
  readonly category?: AuditEventCategory;
  readonly outcome?: AuditEventOutcome;
  readonly resourceType?: string;
  readonly projectId?: string;
}

const uid = (userId: string | undefined) => userId ?? 'anon';

export const queryKeys = {
  workspaces: {
    all: (userId: string | undefined) => ['workspaces', uid(userId)] as const,
    detail: (userId: string | undefined, workspaceSlug: string | undefined) =>
      ['workspace', uid(userId), workspaceSlug ?? ''] as const,
    detailPrefix: (userId: string | undefined) => ['workspace', uid(userId)] as const,
  },
  projects: {
    list: (userId: string | undefined, workspaceId: string | undefined) =>
      ['projects', uid(userId), workspaceId ?? ''] as const,
    detail: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectSlug: string | undefined,
    ) => ['project', uid(userId), workspaceId ?? '', projectSlug ?? ''] as const,
    detailPrefix: (userId: string | undefined, workspaceId: string | undefined) =>
      ['project', uid(userId), workspaceId ?? ''] as const,
    summary: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['project-summary', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    summaryPrefix: (userId: string | undefined, workspaceId: string | undefined) =>
      ['project-summary', uid(userId), workspaceId ?? ''] as const,
  },
  members: {
    list: (userId: string | undefined, workspaceId: string | undefined) =>
      ['members', uid(userId), workspaceId ?? ''] as const,
    permissions: (
      userId: string | undefined,
      workspaceId: string | undefined,
      memberId: string | undefined,
    ) => ['member-permissions', uid(userId), workspaceId ?? '', memberId ?? ''] as const,
    permissionsPrefix: (userId: string | undefined, workspaceId: string | undefined) =>
      ['member-permissions', uid(userId), workspaceId ?? ''] as const,
  },
  invitations: {
    list: (userId: string | undefined, workspaceId: string | undefined) =>
      ['invitations', uid(userId), workspaceId ?? ''] as const,
  },
  audit: {
    recent: (userId: string | undefined, workspaceId: string | undefined, limit: number) =>
      ['audit-events', uid(userId), workspaceId ?? '', limit] as const,
    page: (
      userId: string | undefined,
      workspaceId: string | undefined,
      options: AuditPageKeyOptions,
    ) =>
      [
        'audit-events',
        uid(userId),
        workspaceId ?? '',
        'page',
        options.limit ?? 20,
        options.cursor ?? '',
        options.category ?? '',
        options.outcome ?? '',
        options.resourceType ?? '',
        options.projectId ?? '',
      ] as const,
    workspacePrefix: (userId: string | undefined, workspaceId: string | undefined) =>
      ['audit-events', uid(userId), workspaceId ?? ''] as const,
  },
  collections: {
    list: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['collections', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    projectList: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['project-collections', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
  devices: {
    registry: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['device-registry', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    activityPrefix: (userId: string | undefined, workspaceId: string | undefined) =>
      ['device-activity', uid(userId), workspaceId ?? ''] as const,
  },
  sync: {
    receipts: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['sync-receipts', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    changeLog: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['sync-change-log', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    operations: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['project-operations', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
  notifications: {
    all: () => ['notifications'] as const,
    counts: (userId: string | undefined) => ['notifications', 'counts', userId] as const,
    listPrefix: (userId: string | undefined) => ['notifications', 'list', userId] as const,
    preferences: (userId: string | undefined) => ['notifications', 'preferences', userId] as const,
  },
  monitoring: {
    readiness: (apiBaseUrl: string) => ['api-readiness', apiBaseUrl] as const,
    topology: (apiBaseUrl: string) => ['topology-monitoring', apiBaseUrl] as const,
  },
} as const;
