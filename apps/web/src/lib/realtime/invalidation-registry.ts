import type { QueryKey } from '@tanstack/react-query';
import type { RealtimeSignalEnvelope } from '@synclab/permissions';
import { queryKeys } from './query-keys';

export interface InvalidationResolution {
  /** Exact TanStack Query prefixes to invalidate (never the whole cache). */
  readonly queryKeys: readonly QueryKey[];
  /** True when the event should wake the coalesced sync pull/reconcile pipeline. */
  readonly wakesSync: boolean;
  /** True when membership revocation should force permission/access revalidation. */
  readonly triggersAccessRevalidation: boolean;
}

/**
 * Centralized event-to-query invalidation registry (`RT-04`).
 * Ensures committed domain events invalidate only the dependent resources —
 * preventing full-app refetch storms and cross-workspace/project cache leaks.
 */
export function resolveInvalidationsForEvent(
  event: RealtimeSignalEnvelope,
  currentUserId: string | undefined,
): InvalidationResolution {
  const keys: QueryKey[] = [];
  let wakesSync = false;
  let triggersAccessRevalidation = false;

  const wsId = event.workspaceId;
  const projId = event.projectId;
  if (
    wsId &&
    projId &&
    (event.eventType.startsWith('device.') ||
      event.eventType.startsWith('sync.') ||
      event.eventType.startsWith('conflict.') ||
      event.eventType === 'collection.changed')
  ) {
    keys.push(queryKeys.crdt.snapshot(currentUserId, wsId, projId));
    keys.push(queryKeys.causality.snapshot(currentUserId, wsId, projId));
  }

  switch (event.eventType) {
    case 'notification.created':
    case 'notification.read':
    case 'notification.updated':
      keys.push(queryKeys.notifications.all());
      break;

    case 'profile.updated':
      if (wsId) keys.push(queryKeys.members.list(currentUserId, wsId));
      break;

    case 'workspace.updated':
    case 'workspace.archived':
    case 'workspace.restored':
      keys.push(queryKeys.workspaces.all(currentUserId));
      keys.push(queryKeys.workspaces.detailPrefix(currentUserId));
      if (wsId) {
        keys.push(queryKeys.audit.workspacePrefix(currentUserId, wsId));
      }
      break;

    case 'membership.changed':
    case 'membership.revoked':
      keys.push(queryKeys.workspaces.all(currentUserId));
      keys.push(queryKeys.workspaces.detailPrefix(currentUserId));
      if (wsId) {
        keys.push(queryKeys.members.list(currentUserId, wsId));
        keys.push(queryKeys.members.permissionsPrefix(currentUserId, wsId));
        keys.push(queryKeys.audit.workspacePrefix(currentUserId, wsId));
      }
      if (event.eventType === 'membership.revoked') {
        triggersAccessRevalidation = true;
      }
      break;

    case 'invitation.changed':
      if (wsId) {
        keys.push(queryKeys.invitations.list(currentUserId, wsId));
        keys.push(queryKeys.audit.workspacePrefix(currentUserId, wsId));
      }
      break;

    case 'project.created':
    case 'project.updated':
    case 'project.archived':
    case 'project.restored':
    case 'project.deleted':
      keys.push(queryKeys.workspaces.all(currentUserId));
      keys.push(queryKeys.workspaces.detailPrefix(currentUserId));
      if (wsId) {
        keys.push(queryKeys.projects.list(currentUserId, wsId));
        keys.push(queryKeys.projects.detailPrefix(currentUserId, wsId));
        keys.push(queryKeys.projects.summaryPrefix(currentUserId, wsId));
        keys.push(queryKeys.audit.workspacePrefix(currentUserId, wsId));
      }
      break;

    case 'collection.changed':
      if (wsId && projId) {
        keys.push(queryKeys.collections.list(currentUserId, wsId, projId));
        keys.push(queryKeys.collections.projectList(currentUserId, wsId, projId));
        keys.push(queryKeys.projects.summary(currentUserId, wsId, projId));
      }
      break;

    case 'device.registered':
    case 'device.updated':
    case 'device.removed':
      if (wsId && projId) {
        keys.push(queryKeys.devices.registry(currentUserId, wsId, projId));
        keys.push(queryKeys.projects.summary(currentUserId, wsId, projId));
      }
      if (wsId) {
        keys.push(queryKeys.devices.activityPrefix(currentUserId, wsId));
        keys.push(queryKeys.audit.workspacePrefix(currentUserId, wsId));
      }
      break;

    case 'sync.receipt.committed':
    case 'sync.changes.available':
    case 'sync.checkpoint.updated':
      wakesSync = event.eventType === 'sync.changes.available';
      if (wsId && projId) {
        keys.push(queryKeys.sync.receipts(currentUserId, wsId, projId));
        keys.push(queryKeys.sync.changeLog(currentUserId, wsId, projId));
        keys.push(queryKeys.sync.operations(currentUserId, wsId, projId));
        keys.push(queryKeys.projects.summary(currentUserId, wsId, projId));
      }
      break;

    case 'conflict.detected':
    case 'conflict.resolved':
      if (wsId && projId) {
        keys.push(queryKeys.conflicts.projectPrefix(currentUserId, wsId, projId));
        keys.push(queryKeys.sync.operations(currentUserId, wsId, projId));
        keys.push(queryKeys.sync.receipts(currentUserId, wsId, projId));
        keys.push(queryKeys.sync.changeLog(currentUserId, wsId, projId));
        keys.push(queryKeys.projects.summary(currentUserId, wsId, projId));
      }
      if (wsId) {
        keys.push(queryKeys.audit.workspacePrefix(currentUserId, wsId));
      }
      break;

    case 'simulation.updated':
      if (wsId && projId) {
        keys.push(queryKeys.projects.summary(currentUserId, wsId, projId));
      }
      break;

    case 'settings.updated':
      if (wsId && projId) {
        keys.push(queryKeys.projects.detailPrefix(currentUserId, wsId));
        keys.push(queryKeys.projects.summary(currentUserId, wsId, projId));
      } else if (wsId) {
        keys.push(queryKeys.workspaces.detailPrefix(currentUserId));
      }
      break;

    case 'audit.created':
    case 'activity.created':
      if (wsId) {
        keys.push(queryKeys.audit.workspacePrefix(currentUserId, wsId));
      }
      break;

    case 'monitoring.updated':
      keys.push(['api-readiness']);
      keys.push(['topology-monitoring']);
      break;

    case 'auth.session.changed':
      triggersAccessRevalidation = true;
      break;
  }

  return { queryKeys: keys, wakesSync, triggersAccessRevalidation };
}
