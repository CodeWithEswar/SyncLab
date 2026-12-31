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

export interface NotificationRecord {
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

export interface NotificationListQuery {
  readonly view: NotificationView;
  readonly category?: NotificationCategory | undefined;
  readonly workspaceId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly q?: string | undefined;
  readonly sort: NotificationSort;
  readonly limit: number;
  readonly cursor?: string | undefined;
}

export interface NotificationListPage {
  readonly notifications: readonly NotificationRecord[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface NotificationCounts {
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

export interface NotificationsRepository {
  list(token: string, userId: string, query: NotificationListQuery): Promise<NotificationListPage>;
  getCounts(token: string, userId: string): Promise<NotificationCounts>;
  applyAction(
    token: string,
    userId: string,
    notificationId: string,
    action: NotificationBulkAction,
  ): Promise<NotificationRecord | null>;
  applyBulkAction(
    token: string,
    userId: string,
    ids: readonly string[],
    action: NotificationBulkAction,
  ): Promise<number>;
  markAllRead(
    token: string,
    userId: string,
    filters?: {
      readonly workspaceId?: string | undefined;
      readonly category?: NotificationCategory | undefined;
    },
  ): Promise<number>;
  getPreferences(token: string, userId: string): Promise<NotificationPreferencesMap>;
  updatePreferences(
    token: string,
    userId: string,
    preferences: NotificationPreferencesMap,
  ): Promise<NotificationPreferencesMap>;
}
