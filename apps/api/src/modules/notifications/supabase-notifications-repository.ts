import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  parseWorkspaceAvatarConfig,
  sanitizeNotificationMetadata,
  sanitizeNotificationPreferences,
  type NotificationBulkAction,
  type NotificationCategory,
  type NotificationPreferencesMap,
  type NotificationSeverity,
} from '@synclab/permissions';
import type { ApiConfig } from '../../env.js';
import { createUserSupabaseClient } from '../../infrastructure/supabase/client.js';
import { decodeCursor, encodeCursor } from './schemas.js';
import type {
  NotificationCounts,
  NotificationListPage,
  NotificationListQuery,
  NotificationRecord,
  NotificationsRepository,
} from './types.js';

function buildStateUpdate(
  action: NotificationBulkAction,
  nowIso: string,
): Record<string, string | null> {
  switch (action) {
    case 'read':
      return { read_at: nowIso };
    case 'unread':
      return { read_at: null };
    case 'save':
      return { saved_at: nowIso };
    case 'unsave':
      return { saved_at: null };
    case 'done':
      return { done_at: nowIso, read_at: nowIso };
    case 'restore':
      return { done_at: null };
  }
}

export class SupabaseNotificationsRepository implements NotificationsRepository {
  public constructor(private readonly config: ApiConfig) {}

  private client(token: string) {
    return createUserSupabaseClient(this.config, token);
  }

  private async enrichRows(
    client: ReturnType<typeof createUserSupabaseClient>,
    rows: Record<string, unknown>[],
  ): Promise<NotificationRecord[]> {
    if (rows.length === 0) return [];

    const wsIds = [
      ...new Set(
        rows.map((r) => r['workspace_id']).filter((v): v is string => typeof v === 'string'),
      ),
    ];
    const projIds = [
      ...new Set(
        rows.map((r) => r['project_id']).filter((v): v is string => typeof v === 'string'),
      ),
    ];
    const actorIds = [
      ...new Set(rows.map((r) => r['actor_id']).filter((v): v is string => typeof v === 'string')),
    ];

    const [wsRes, projRes, profRes] = await Promise.all([
      wsIds.length > 0
        ? client.from('workspaces').select('id, name, slug, avatar_config, status').in('id', wsIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      projIds.length > 0
        ? client.from('projects').select('id, name, slug, status').in('id', projIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      actorIds.length > 0
        ? client.from('profiles').select('id, display_name, avatar_url').in('id', actorIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    ]);

    const wsMap = new Map<string, Record<string, unknown>>();
    for (const w of (wsRes.data ?? []) as Record<string, unknown>[]) {
      wsMap.set(String(w['id']), w);
    }
    const projMap = new Map<string, Record<string, unknown>>();
    for (const p of (projRes.data ?? []) as Record<string, unknown>[]) {
      projMap.set(String(p['id']), p);
    }
    const profMap = new Map<string, Record<string, unknown>>();
    for (const pr of (profRes.data ?? []) as Record<string, unknown>[]) {
      profMap.set(String(pr['id']), pr);
    }

    return rows.map((row) => {
      const meta = sanitizeNotificationMetadata(row['metadata']);
      const wsId = typeof row['workspace_id'] === 'string' ? row['workspace_id'] : null;
      const projId = typeof row['project_id'] === 'string' ? row['project_id'] : null;
      const actorId = typeof row['actor_id'] === 'string' ? row['actor_id'] : null;
      const ws = wsId ? wsMap.get(wsId) : undefined;
      const proj = projId ? projMap.get(projId) : undefined;
      const prof = actorId ? profMap.get(actorId) : undefined;
      const eventType = String(row['event_type'] ?? '');

      const workspaceAvailable = Boolean(ws);
      const isOperationalEvent =
        eventType.startsWith('storage.') ||
        eventType.startsWith('protocol.') ||
        eventType.startsWith('sync.') ||
        eventType.startsWith('conflict.') ||
        eventType.startsWith('observability.');
      const resourceAvailable =
        eventType === 'member.removed' || isOperationalEvent
          ? true
          : eventType === 'project.deleted'
            ? workspaceAvailable
            : eventType.startsWith('project.')
              ? Boolean(ws && proj)
              : workspaceAvailable;

      return {
        id: String(row['id']),
        recipientUserId: String(row['recipient_user_id']),
        sourceEventId: typeof row['source_event_id'] === 'string' ? row['source_event_id'] : null,
        eventType,
        category: row['category'] as NotificationCategory,
        severity: row['severity'] as NotificationSeverity,
        workspaceId: wsId,
        workspaceName:
          typeof ws?.['name'] === 'string'
            ? ws['name']
            : typeof meta['workspaceName'] === 'string'
              ? meta['workspaceName']
              : null,
        workspaceSlug:
          typeof ws?.['slug'] === 'string'
            ? ws['slug']
            : typeof meta['workspaceSlug'] === 'string'
              ? meta['workspaceSlug']
              : null,
        workspaceAvatarConfig: ws ? parseWorkspaceAvatarConfig(ws['avatar_config']) : null,
        projectId: projId,
        projectName:
          typeof proj?.['name'] === 'string'
            ? proj['name']
            : typeof meta['projectName'] === 'string'
              ? meta['projectName']
              : null,
        projectSlug:
          typeof proj?.['slug'] === 'string'
            ? proj['slug']
            : typeof meta['projectSlug'] === 'string'
              ? meta['projectSlug']
              : null,
        actorId,
        actorDisplayName:
          actorId === null
            ? 'System'
            : typeof prof?.['display_name'] === 'string' && prof['display_name'].trim().length > 0
              ? prof['display_name']
              : null,
        actorAvatarUrl: typeof prof?.['avatar_url'] === 'string' ? prof['avatar_url'] : null,
        title: String(row['title'] ?? ''),
        message: String(row['message'] ?? ''),
        resourceType: String(row['resource_type'] ?? 'workspace'),
        resourceId: typeof row['resource_id'] === 'string' ? row['resource_id'] : null,
        resourceAvailable,
        metadata: meta,
        readAt: typeof row['read_at'] === 'string' ? row['read_at'] : null,
        savedAt: typeof row['saved_at'] === 'string' ? row['saved_at'] : null,
        doneAt: typeof row['done_at'] === 'string' ? row['done_at'] : null,
        createdAt: String(row['created_at']),
      };
    });
  }

  public async list(
    token: string,
    userId: string,
    query: NotificationListQuery,
  ): Promise<NotificationListPage> {
    const client = this.client(token);
    let q = client
      .from('notifications')
      .select(
        'id, recipient_user_id, source_event_id, event_type, category, severity, workspace_id, project_id, actor_id, title, message, resource_type, resource_id, metadata, read_at, saved_at, done_at, created_at',
      )
      .eq('recipient_user_id', userId);

    if (query.view === 'inbox') q = q.is('done_at', null);
    else if (query.view === 'unread') q = q.is('done_at', null).is('read_at', null);
    else if (query.view === 'saved') q = q.not('saved_at', 'is', null);
    else if (query.view === 'done') q = q.not('done_at', 'is', null);

    if (query.category) q = q.eq('category', query.category);
    if (query.workspaceId) q = q.eq('workspace_id', query.workspaceId);
    if (query.projectId) q = q.eq('project_id', query.projectId);

    if (query.q) {
      const escaped = query.q.replace(/[%_,()]/g, ' ').trim();
      if (escaped.length > 0) {
        q = q.or(`title.ilike.%${escaped}%,message.ilike.%${escaped}%,category.ilike.%${escaped}%`);
      }
    }

    const ascending = query.sort === 'oldest';
    q = q.order('created_at', { ascending }).order('id', { ascending });

    if (query.cursor) {
      const parsed = decodeCursor(query.cursor);
      if (parsed) {
        if (ascending) {
          q = q.or(
            `created_at.gt.${parsed.createdAt},and(created_at.eq.${parsed.createdAt},id.gt.${parsed.id})`,
          );
        } else {
          q = q.or(
            `created_at.lt.${parsed.createdAt},and(created_at.eq.${parsed.createdAt},id.lt.${parsed.id})`,
          );
        }
      }
    }

    const { data, error } = await q.limit(query.limit + 1);
    if (error) throw new Error('Failed to load notifications.', { cause: error });

    const rawRows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rawRows.length > query.limit;
    const sliced = hasMore ? rawRows.slice(0, query.limit) : rawRows;
    const notifications = await this.enrichRows(client, sliced);
    const last = notifications[notifications.length - 1];

    return {
      notifications,
      hasMore,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  public async getCounts(token: string, userId: string): Promise<NotificationCounts> {
    const client = this.client(token);
    const [unreadRes, inboxRes, savedRes, doneRes] = await Promise.all([
      client
        .from('notifications')
        .select('category, workspace_id')
        .eq('recipient_user_id', userId)
        .is('done_at', null)
        .is('read_at', null)
        .limit(1000),
      client
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_user_id', userId)
        .is('done_at', null),
      client
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_user_id', userId)
        .not('saved_at', 'is', null),
      client
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_user_id', userId)
        .not('done_at', 'is', null),
    ]);

    if (unreadRes.error) {
      throw new Error('Failed to load notification counts.', { cause: unreadRes.error });
    }

    const byCategory: Record<NotificationCategory, number> = {
      workspace: 0,
      project: 0,
      membership: 0,
      invitation: 0,
      permissions: 0,
      operations: 0,
    };
    const byWs = new Map<string, number>();

    for (const row of unreadRes.data ?? []) {
      const cat = row['category'] as NotificationCategory;
      if (cat in byCategory) byCategory[cat] += 1;
      if (typeof row['workspace_id'] === 'string') {
        const wsId = row['workspace_id'];
        byWs.set(wsId, (byWs.get(wsId) ?? 0) + 1);
      }
    }

    return {
      unread: (unreadRes.data ?? []).length,
      inbox: inboxRes.count ?? 0,
      saved: savedRes.count ?? 0,
      done: doneRes.count ?? 0,
      byCategory,
      byWorkspace: [...byWs.entries()].map(([workspaceId, unreadCount]) => ({
        workspaceId,
        unreadCount,
      })),
    };
  }

  public async applyAction(
    token: string,
    userId: string,
    notificationId: string,
    action: NotificationBulkAction,
  ): Promise<NotificationRecord | null> {
    const client = this.client(token);
    const { data, error } = await client
      .from('notifications')
      .update(buildStateUpdate(action, new Date().toISOString()))
      .eq('id', notificationId)
      .eq('recipient_user_id', userId)
      .select(
        'id, recipient_user_id, source_event_id, event_type, category, severity, workspace_id, project_id, actor_id, title, message, resource_type, resource_id, metadata, read_at, saved_at, done_at, created_at',
      )
      .maybeSingle();
    if (error) throw new Error('Failed to update notification.', { cause: error });
    if (!data) return null;
    const [enriched] = await this.enrichRows(client, [data as Record<string, unknown>]);
    return enriched ?? null;
  }

  public async applyBulkAction(
    token: string,
    userId: string,
    ids: readonly string[],
    action: NotificationBulkAction,
  ): Promise<number> {
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) return 0;
    const client = this.client(token);
    const { data, error } = await client
      .from('notifications')
      .update(buildStateUpdate(action, new Date().toISOString()))
      .in('id', uniqueIds)
      .eq('recipient_user_id', userId)
      .select('id');
    if (error) throw new Error('Failed to update notifications.', { cause: error });
    return (data ?? []).length;
  }

  public async markAllRead(
    token: string,
    userId: string,
    filters?: {
      readonly workspaceId?: string | undefined;
      readonly category?: NotificationCategory | undefined;
    },
  ): Promise<number> {
    const client = this.client(token);
    let q = client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('recipient_user_id', userId)
      .is('done_at', null)
      .is('read_at', null);

    if (filters?.workspaceId) q = q.eq('workspace_id', filters.workspaceId);
    if (filters?.category) q = q.eq('category', filters.category);

    const { data, error } = await q.select('id');
    if (error) throw new Error('Failed to mark notifications as read.', { cause: error });
    return (data ?? []).length;
  }

  public async getPreferences(token: string, userId: string): Promise<NotificationPreferencesMap> {
    const client = this.client(token);
    const { data, error } = await client
      .from('notification_preferences')
      .select('enabled_categories')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error('Failed to load notification preferences.', { cause: error });
    if (!data) return DEFAULT_NOTIFICATION_PREFERENCES;
    return sanitizeNotificationPreferences(data['enabled_categories']);
  }

  public async updatePreferences(
    token: string,
    userId: string,
    preferences: NotificationPreferencesMap,
  ): Promise<NotificationPreferencesMap> {
    const safe = sanitizeNotificationPreferences(preferences);
    const client = this.client(token);
    const { data, error } = await client
      .from('notification_preferences')
      .upsert(
        {
          user_id: userId,
          enabled_categories: safe,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
      .select('enabled_categories')
      .single();
    if (error) throw new Error('Failed to update notification preferences.', { cause: error });
    return sanitizeNotificationPreferences(data?.['enabled_categories']);
  }
}
