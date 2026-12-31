import type {
  NotificationBulkAction,
  NotificationCategory,
  NotificationPreferencesMap,
  NotificationSeverity,
  NotificationSort,
  NotificationView,
  SafeNotificationMetadata,
  WorkspaceAvatarConfig,
} from '@synclab/permissions';
import { apiRequest } from '../workspaces/workspace-api';

export interface NotificationDto {
  readonly id: string;
  readonly recipientUserId: string;
  readonly sourceEventId: string | null;
  readonly eventType: string;
  readonly category: NotificationCategory;
  readonly severity: NotificationSeverity;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspaceSlug: string | null;
  readonly workspaceAvatarConfig: WorkspaceAvatarConfig | null;
  readonly projectId: string | null;
  readonly projectName: string | null;
  readonly projectSlug: string | null;
  readonly actorId: string | null;
  readonly actorDisplayName: string | null;
  readonly actorAvatarUrl: string | null;
  readonly title: string;
  readonly message: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly resourceAvailable: boolean;
  readonly metadata: SafeNotificationMetadata;
  readonly readAt: string | null;
  readonly savedAt: string | null;
  readonly doneAt: string | null;
  readonly createdAt: string;
}

export interface NotificationCountsDto {
  readonly unread: number;
  readonly inbox: number;
  readonly saved: number;
  readonly done: number;
  readonly byCategory: Readonly<Record<NotificationCategory, number>>;
  readonly byWorkspace: readonly {
    readonly workspaceId: string;
    readonly unreadCount: number;
  }[];
}

export interface NotificationListPageDto {
  readonly notifications: readonly NotificationDto[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface NotificationListParams {
  readonly view: NotificationView;
  readonly category?: NotificationCategory | undefined;
  readonly workspaceId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly q?: string | undefined;
  readonly sort?: NotificationSort | undefined;
  readonly limit?: number | undefined;
  readonly cursor?: string | undefined;
}

export function fetchNotifications(
  baseUrl: string,
  token: string,
  params: NotificationListParams,
  signal?: AbortSignal,
): Promise<NotificationListPageDto> {
  const qs = new URLSearchParams();
  qs.set('view', params.view);
  if (params.category) qs.set('category', params.category);
  if (params.workspaceId) qs.set('workspaceId', params.workspaceId);
  if (params.projectId) qs.set('projectId', params.projectId);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.sort) qs.set('sort', params.sort);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.cursor) qs.set('cursor', params.cursor);
  return apiRequest<NotificationListPageDto>(baseUrl, `/v1/notifications?${qs.toString()}`, token, {
    ...(signal ? { signal } : {}),
  });
}

export function fetchNotificationCounts(
  baseUrl: string,
  token: string,
  signal?: AbortSignal,
): Promise<NotificationCountsDto> {
  return apiRequest<NotificationCountsDto>(baseUrl, '/v1/notifications/counts', token, {
    ...(signal ? { signal } : {}),
  });
}

export function mutateNotificationAction(
  baseUrl: string,
  token: string,
  id: string,
  action: NotificationBulkAction,
): Promise<{ notification: NotificationDto }> {
  return apiRequest<{ notification: NotificationDto }>(
    baseUrl,
    `/v1/notifications/${encodeURIComponent(id)}/${action}`,
    token,
    { method: 'POST' },
  );
}

export function mutateNotificationsBulk(
  baseUrl: string,
  token: string,
  ids: readonly string[],
  action: NotificationBulkAction,
): Promise<{ updatedCount: number }> {
  return apiRequest<{ updatedCount: number }>(baseUrl, '/v1/notifications/bulk', token, {
    method: 'POST',
    body: JSON.stringify({ ids, action }),
  });
}

export function mutateMarkAllNotificationsRead(
  baseUrl: string,
  token: string,
  filters?: {
    readonly workspaceId?: string | undefined;
    readonly category?: NotificationCategory | undefined;
  },
): Promise<{ updatedCount: number }> {
  return apiRequest<{ updatedCount: number }>(baseUrl, '/v1/notifications/mark-all-read', token, {
    method: 'POST',
    body: JSON.stringify(filters ?? {}),
  });
}

export function fetchNotificationPreferences(
  baseUrl: string,
  token: string,
): Promise<{ preferences: NotificationPreferencesMap; channel: 'in_app' }> {
  return apiRequest<{ preferences: NotificationPreferencesMap; channel: 'in_app' }>(
    baseUrl,
    '/v1/notifications/preferences',
    token,
  );
}

export function saveNotificationPreferences(
  baseUrl: string,
  token: string,
  preferences: NotificationPreferencesMap,
): Promise<{ preferences: NotificationPreferencesMap; channel: 'in_app' }> {
  return apiRequest<{ preferences: NotificationPreferencesMap; channel: 'in_app' }>(
    baseUrl,
    '/v1/notifications/preferences',
    token,
    {
      method: 'PUT',
      body: JSON.stringify(preferences),
    },
  );
}
