import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  sanitizeNotificationPreferences,
  type NotificationBulkAction,
  type NotificationCategory,
  type NotificationPreferencesMap,
} from '@synclab/permissions';
import { decodeCursor, encodeCursor } from './schemas.js';
import type {
  NotificationCounts,
  NotificationListPage,
  NotificationListQuery,
  NotificationRecord,
  NotificationsRepository,
} from './types.js';

function applyStatePatch(
  item: NotificationRecord,
  action: NotificationBulkAction,
  nowIso: string,
): NotificationRecord {
  switch (action) {
    case 'read':
      return { ...item, readAt: item.readAt ?? nowIso };
    case 'unread':
      return { ...item, readAt: null };
    case 'save':
      return { ...item, savedAt: item.savedAt ?? nowIso };
    case 'unsave':
      return { ...item, savedAt: null };
    case 'done':
      return { ...item, doneAt: item.doneAt ?? nowIso, readAt: item.readAt ?? nowIso };
    case 'restore':
      return { ...item, doneAt: null };
  }
}

export class MemoryNotificationsRepository implements NotificationsRepository {
  private readonly items = new Map<string, NotificationRecord>();
  private readonly prefs = new Map<string, NotificationPreferencesMap>();

  public seed(record: NotificationRecord): void {
    this.items.set(record.id, record);
  }

  public async list(
    _token: string,
    userId: string,
    query: NotificationListQuery,
  ): Promise<NotificationListPage> {
    const search = query.q?.toLowerCase();
    let list = [...this.items.values()].filter((n) => n.recipientUserId === userId);

    if (query.view === 'inbox') list = list.filter((n) => n.doneAt === null);
    else if (query.view === 'unread')
      list = list.filter((n) => n.doneAt === null && n.readAt === null);
    else if (query.view === 'saved') list = list.filter((n) => n.savedAt !== null);
    else if (query.view === 'done') list = list.filter((n) => n.doneAt !== null);

    if (query.category) list = list.filter((n) => n.category === query.category);
    if (query.workspaceId) list = list.filter((n) => n.workspaceId === query.workspaceId);
    if (query.projectId) list = list.filter((n) => n.projectId === query.projectId);
    if (search) {
      list = list.filter((n) => {
        const hay = [
          n.title,
          n.message,
          n.workspaceName ?? '',
          n.projectName ?? '',
          n.actorDisplayName ?? '',
          n.category,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(search);
      });
    }

    list.sort((a, b) => {
      const diff =
        query.sort === 'oldest'
          ? Date.parse(a.createdAt) - Date.parse(b.createdAt)
          : Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (diff !== 0) return diff;
      return query.sort === 'oldest' ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id);
    });

    if (query.cursor) {
      const parsed = decodeCursor(query.cursor);
      if (parsed) {
        const cursorMs = Date.parse(parsed.createdAt);
        list = list.filter((item) => {
          const itemMs = Date.parse(item.createdAt);
          if (query.sort === 'oldest') {
            return itemMs > cursorMs || (itemMs === cursorMs && item.id > parsed.id);
          }
          return itemMs < cursorMs || (itemMs === cursorMs && item.id < parsed.id);
        });
      }
    }

    const page = list.slice(0, query.limit);
    const hasMore = list.length > query.limit;
    const last = page[page.length - 1];
    return {
      notifications: page,
      hasMore,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  public async getCounts(_token: string, userId: string): Promise<NotificationCounts> {
    const owned = [...this.items.values()].filter((n) => n.recipientUserId === userId);
    const byCategory: Record<NotificationCategory, number> = {
      workspace: 0,
      project: 0,
      membership: 0,
      invitation: 0,
      permissions: 0,
      operations: 0,
    };
    const byWs = new Map<string, number>();
    let unread = 0;
    let inbox = 0;
    let saved = 0;
    let done = 0;

    for (const n of owned) {
      if (n.savedAt !== null) saved += 1;
      if (n.doneAt !== null) {
        done += 1;
      } else {
        inbox += 1;
        if (n.readAt === null) {
          unread += 1;
          byCategory[n.category] += 1;
          if (n.workspaceId) {
            byWs.set(n.workspaceId, (byWs.get(n.workspaceId) ?? 0) + 1);
          }
        }
      }
    }

    return {
      unread,
      inbox,
      saved,
      done,
      byCategory,
      byWorkspace: [...byWs.entries()].map(([workspaceId, unreadCount]) => ({
        workspaceId,
        unreadCount,
      })),
    };
  }

  public async applyAction(
    _token: string,
    userId: string,
    notificationId: string,
    action: NotificationBulkAction,
  ): Promise<NotificationRecord | null> {
    const existing = this.items.get(notificationId);
    if (!existing || existing.recipientUserId !== userId) return null;
    const updated = applyStatePatch(existing, action, new Date().toISOString());
    this.items.set(notificationId, updated);
    return updated;
  }

  public async applyBulkAction(
    _token: string,
    userId: string,
    ids: readonly string[],
    action: NotificationBulkAction,
  ): Promise<number> {
    const nowIso = new Date().toISOString();
    let count = 0;
    for (const id of new Set(ids)) {
      const existing = this.items.get(id);
      if (!existing || existing.recipientUserId !== userId) continue;
      this.items.set(id, applyStatePatch(existing, action, nowIso));
      count += 1;
    }
    return count;
  }

  public async markAllRead(
    _token: string,
    userId: string,
    filters?: {
      readonly workspaceId?: string | undefined;
      readonly category?: NotificationCategory | undefined;
    },
  ): Promise<number> {
    const nowIso = new Date().toISOString();
    let count = 0;
    for (const [id, n] of this.items.entries()) {
      if (n.recipientUserId !== userId) continue;
      if (n.doneAt !== null || n.readAt !== null) continue;
      if (filters?.workspaceId && n.workspaceId !== filters.workspaceId) continue;
      if (filters?.category && n.category !== filters.category) continue;
      this.items.set(id, { ...n, readAt: nowIso });
      count += 1;
    }
    return count;
  }

  public async getPreferences(_token: string, userId: string): Promise<NotificationPreferencesMap> {
    return this.prefs.get(userId) ?? DEFAULT_NOTIFICATION_PREFERENCES;
  }

  public async updatePreferences(
    _token: string,
    userId: string,
    preferences: NotificationPreferencesMap,
  ): Promise<NotificationPreferencesMap> {
    const safe = sanitizeNotificationPreferences(preferences);
    this.prefs.set(userId, safe);
    return safe;
  }
}
