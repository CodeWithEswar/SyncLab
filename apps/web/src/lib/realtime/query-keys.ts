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
    operationList: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
      filters: { readonly status?: string; readonly search?: string; readonly limit?: number },
    ) =>
      [
        'project-operations',
        uid(userId),
        workspaceId ?? '',
        projectId ?? '',
        'list',
        filters.status ?? 'all',
        filters.search ?? '',
        filters.limit ?? 100,
      ] as const,
    operationDetail: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
      operationId: string | undefined,
    ) =>
      [
        'project-operations',
        uid(userId),
        workspaceId ?? '',
        projectId ?? '',
        'detail',
        operationId ?? '',
      ] as const,
  },
  notifications: {
    all: () => ['notifications'] as const,
    counts: (userId: string | undefined) => ['notifications', 'counts', userId] as const,
    listPrefix: (userId: string | undefined) => ['notifications', 'list', userId] as const,
    preferences: (userId: string | undefined) => ['notifications', 'preferences', userId] as const,
  },
  datasets: {
    runs: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['dataset-runs', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    inventory: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['dataset-inventory', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    ledger: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['dataset-ledger', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    invariants: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['dataset-invariants', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
  conflicts: {
    list: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
      status = 'all',
    ) => ['project-conflicts', uid(userId), workspaceId ?? '', projectId ?? '', status] as const,
    projectPrefix: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['project-conflicts', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
  monitoring: {
    readiness: (apiBaseUrl: string) => ['api-readiness', apiBaseUrl] as const,
    topology: (apiBaseUrl: string) => ['topology-monitoring', apiBaseUrl] as const,
  },
  network: {
    policies: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['network-policies', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
  consistency: {
    runs: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['consistency-runs', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
    manifests: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['consistency-manifests', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
  replay: {
    experiments: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['replay-experiments', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
  causality: {
    snapshot: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['causality-snapshot', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
  crdt: {
    snapshot: (
      userId: string | undefined,
      workspaceId: string | undefined,
      projectId: string | undefined,
    ) => ['crdt-snapshot', uid(userId), workspaceId ?? '', projectId ?? ''] as const,
  },
} as const;
