import { useCallback, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import type {
  NotificationBulkAction,
  NotificationCategory,
  NotificationPreferencesMap,
  NotificationView,
} from '@synclab/permissions';
import type { WebConfig } from '../../env';
import { getSupabaseBrowserClient } from '../../lib/supabase/client';
import { useAuth } from '../auth/providers/AuthProvider';
import {
  fetchNotificationCounts,
  fetchNotificationPreferences,
  fetchNotifications,
  mutateMarkAllNotificationsRead,
  mutateNotificationAction,
  mutateNotificationsBulk,
  saveNotificationPreferences,
  type NotificationCountsDto,
  type NotificationDto,
  type NotificationListPageDto,
  type NotificationListParams,
} from './notification-api';

const BROADCAST_CHANNEL = 'synclab-notifications-sync';

function broadcastRefresh(userId: string) {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(BROADCAST_CHANNEL);
    ch.postMessage({ type: 'refresh', userId, at: Date.now() });
    ch.close();
  } catch {
    // Ignore unsupported environments.
  }
}

function applyOptimisticItemPatch(
  item: NotificationDto,
  action: NotificationBulkAction,
  nowIso: string,
): NotificationDto {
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

function matchesView(item: NotificationDto, view: NotificationView): boolean {
  if (view === 'inbox') return item.doneAt === null;
  if (view === 'unread') return item.doneAt === null && item.readAt === null;
  if (view === 'saved') return item.savedAt !== null;
  return item.doneAt !== null;
}

function computeCountDelta(
  prev: NotificationCountsDto,
  before: NotificationDto,
  after: NotificationDto,
): NotificationCountsDto {
  const wasInbox = before.doneAt === null;
  const isInbox = after.doneAt === null;
  const wasUnread = wasInbox && before.readAt === null;
  const isUnread = isInbox && after.readAt === null;
  const wasSaved = before.savedAt !== null;
  const isSaved = after.savedAt !== null;
  const wasDone = before.doneAt !== null;
  const isDone = after.doneAt !== null;

  const unreadDelta = (isUnread ? 1 : 0) - (wasUnread ? 1 : 0);
  const inboxDelta = (isInbox ? 1 : 0) - (wasInbox ? 1 : 0);
  const savedDelta = (isSaved ? 1 : 0) - (wasSaved ? 1 : 0);
  const doneDelta = (isDone ? 1 : 0) - (wasDone ? 1 : 0);

  if (unreadDelta === 0 && inboxDelta === 0 && savedDelta === 0 && doneDelta === 0) {
    return prev;
  }

  const nextByCategory = { ...prev.byCategory };
  if (unreadDelta !== 0 && before.category in nextByCategory) {
    nextByCategory[before.category] = Math.max(0, nextByCategory[before.category] + unreadDelta);
  }

  const nextByWorkspace =
    unreadDelta !== 0 && before.workspaceId
      ? prev.byWorkspace
          .map((entry) =>
            entry.workspaceId === before.workspaceId
              ? { ...entry, unreadCount: Math.max(0, entry.unreadCount + unreadDelta) }
              : entry,
          )
          .filter((entry) => entry.unreadCount > 0)
      : prev.byWorkspace;

  return {
    unread: Math.max(0, prev.unread + unreadDelta),
    inbox: Math.max(0, prev.inbox + inboxDelta),
    saved: Math.max(0, prev.saved + savedDelta),
    done: Math.max(0, prev.done + doneDelta),
    byCategory: nextByCategory,
    byWorkspace: nextByWorkspace,
  };
}

interface OptimisticSnapshot {
  readonly lists: [QueryKey, NotificationListPageDto | undefined][];
  readonly counts: [QueryKey, NotificationCountsDto | undefined][];
}

export function useNotificationCountsQuery(config: WebConfig) {
  const { accessMode, identity, getAccessToken } = useAuth();
  const userId = accessMode === 'authenticated' ? identity?.userId : undefined;

  return useQuery({
    queryKey: ['notifications', 'counts', userId],
    enabled: Boolean(userId),
    staleTime: 5_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('AUTH_REQUIRED');
      return fetchNotificationCounts(config.VITE_API_BASE_URL, token, signal);
    },
  });
}

export function useNotificationsListQuery(
  config: WebConfig,
  params: NotificationListParams,
  enabled = true,
) {
  const { accessMode, identity, getAccessToken } = useAuth();
  const userId = accessMode === 'authenticated' ? identity?.userId : undefined;

  return useQuery({
    queryKey: [
      'notifications',
      'list',
      userId,
      params.view,
      params.category ?? '',
      params.workspaceId ?? '',
      params.projectId ?? '',
      params.q ?? '',
      params.sort ?? 'newest',
      params.limit ?? 20,
      params.cursor ?? '',
    ],
    enabled: Boolean(userId) && enabled,
    staleTime: 5_000,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('AUTH_REQUIRED');
      return fetchNotifications(config.VITE_API_BASE_URL, token, params, signal);
    },
  });
}

export function useNotificationPreferencesQuery(config: WebConfig) {
  const { accessMode, identity, getAccessToken } = useAuth();
  const userId = accessMode === 'authenticated' ? identity?.userId : undefined;

  return useQuery({
    queryKey: ['notifications', 'preferences', userId],
    enabled: Boolean(userId),
    staleTime: 60_000,
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('AUTH_REQUIRED');
      return fetchNotificationPreferences(config.VITE_API_BASE_URL, token);
    },
  });
}

export function useNotificationMutations(config: WebConfig) {
  const queryClient = useQueryClient();
  const { identity, getAccessToken } = useAuth();
  const userId = identity?.userId;

  const invalidateAll = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (userId) broadcastRefresh(userId);
  }, [queryClient, userId]);

  const snapshotAndPatchIds = useCallback(
    async (
      ids: ReadonlySet<string>,
      action: NotificationBulkAction,
    ): Promise<OptimisticSnapshot> => {
      await queryClient.cancelQueries({ queryKey: ['notifications', 'list', userId] });
      await queryClient.cancelQueries({ queryKey: ['notifications', 'counts', userId] });

      const lists = queryClient.getQueriesData<NotificationListPageDto>({
        queryKey: ['notifications', 'list', userId],
      });
      const counts = queryClient.getQueriesData<NotificationCountsDto>({
        queryKey: ['notifications', 'counts', userId],
      });

      const nowIso = new Date().toISOString();
      const transitionMap = new Map<string, { before: NotificationDto; after: NotificationDto }>();

      for (const [key, page] of lists) {
        if (!page) continue;
        const view = (key[3] as NotificationView | undefined) ?? 'inbox';
        let changed = false;
        const nextItems: NotificationDto[] = [];

        for (const item of page.notifications) {
          if (!ids.has(item.id)) {
            nextItems.push(item);
            continue;
          }
          const patched = applyOptimisticItemPatch(item, action, nowIso);
          changed = true;
          if (!transitionMap.has(item.id)) {
            transitionMap.set(item.id, { before: item, after: patched });
          }
          if (matchesView(patched, view)) {
            nextItems.push(patched);
          }
        }

        if (changed) {
          queryClient.setQueryData<NotificationListPageDto>(key, {
            ...page,
            notifications: nextItems,
          });
        }
      }

      if (transitionMap.size > 0) {
        for (const [key, currentCounts] of counts) {
          if (!currentCounts) continue;
          let updated = currentCounts;
          for (const { before, after } of transitionMap.values()) {
            updated = computeCountDelta(updated, before, after);
          }
          queryClient.setQueryData<NotificationCountsDto>(key, updated);
        }
      }

      return { lists, counts };
    },
    [queryClient, userId],
  );

  const restoreSnapshot = useCallback(
    (snapshot: OptimisticSnapshot | undefined) => {
      if (!snapshot) return;
      for (const [key, data] of snapshot.lists) {
        queryClient.setQueryData(key, data);
      }
      for (const [key, data] of snapshot.counts) {
        queryClient.setQueryData(key, data);
      }
    },
    [queryClient],
  );

  const itemAction = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: NotificationBulkAction }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('AUTH_REQUIRED');
      return mutateNotificationAction(config.VITE_API_BASE_URL, token, id, action);
    },
    onMutate: async ({ id, action }) => snapshotAndPatchIds(new Set([id]), action),
    onError: (_err, _vars, context) => restoreSnapshot(context),
    onSettled: () => void invalidateAll(),
  });

  const bulkAction = useMutation({
    mutationFn: async ({
      ids,
      action,
    }: {
      ids: readonly string[];
      action: NotificationBulkAction;
    }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('AUTH_REQUIRED');
      return mutateNotificationsBulk(config.VITE_API_BASE_URL, token, ids, action);
    },
    onMutate: async ({ ids, action }) => snapshotAndPatchIds(new Set(ids), action),
    onError: (_err, _vars, context) => restoreSnapshot(context),
    onSettled: () => void invalidateAll(),
  });

  const markAllRead = useMutation({
    mutationFn: async (
      filters?:
        | {
            readonly workspaceId?: string | undefined;
            readonly category?: NotificationCategory | undefined;
          }
        | undefined,
    ) => {
      const token = await getAccessToken();
      if (!token) throw new Error('AUTH_REQUIRED');
      return mutateMarkAllNotificationsRead(config.VITE_API_BASE_URL, token, filters);
    },
    onMutate: async (filters) => {
      await queryClient.cancelQueries({ queryKey: ['notifications', 'list', userId] });
      await queryClient.cancelQueries({ queryKey: ['notifications', 'counts', userId] });

      const lists = queryClient.getQueriesData<NotificationListPageDto>({
        queryKey: ['notifications', 'list', userId],
      });
      const counts = queryClient.getQueriesData<NotificationCountsDto>({
        queryKey: ['notifications', 'counts', userId],
      });
      const nowIso = new Date().toISOString();

      for (const [key, page] of lists) {
        if (!page) continue;
        const view = (key[3] as NotificationView | undefined) ?? 'inbox';
        const nextItems = page.notifications
          .map((item) => {
            if (item.doneAt !== null || item.readAt !== null) return item;
            if (filters?.workspaceId && item.workspaceId !== filters.workspaceId) return item;
            if (filters?.category && item.category !== filters.category) return item;
            return { ...item, readAt: nowIso };
          })
          .filter((item) => matchesView(item, view));
        queryClient.setQueryData<NotificationListPageDto>(key, {
          ...page,
          notifications: nextItems,
        });
      }

      if (!filters?.workspaceId && !filters?.category) {
        for (const [key, currentCounts] of counts) {
          if (!currentCounts) continue;
          queryClient.setQueryData<NotificationCountsDto>(key, {
            ...currentCounts,
            unread: 0,
            byCategory: {
              workspace: 0,
              project: 0,
              membership: 0,
              invitation: 0,
              permissions: 0,
            },
            byWorkspace: [],
          });
        }
      }

      return { lists, counts };
    },
    onError: (_err, _vars, context) => restoreSnapshot(context),
    onSettled: () => void invalidateAll(),
  });

  const updatePreferences = useMutation({
    mutationFn: async (preferences: NotificationPreferencesMap) => {
      const token = await getAccessToken();
      if (!token) throw new Error('AUTH_REQUIRED');
      return saveNotificationPreferences(config.VITE_API_BASE_URL, token, preferences);
    },
    onSuccess: invalidateAll,
  });

  return { itemAction, bulkAction, markAllRead, updatePreferences, invalidateAll };
}

/**
 * Mount once at the root surface (`ApplicationShell` and standalone `/notifications`).
 * - Subscribes to recipient-scoped Supabase Realtime `postgres_changes`
 *   (strictly filtered by `recipient_user_id=eq.${userId}` and protected by RLS).
 * - Debounces rapid bursts slightly to prevent redundant refetches while keeping
 *   badge/list updates nearly instantaneous.
 * - Synchronizes across browser tabs via `BroadcastChannel`.
 * - Reconciles when the tab returns to visibility or network comes back online.
 * - Clears all cached notification queries on sign-out / account switch.
 */
export function useNotificationRealtimeSync(config: WebConfig) {
  const queryClient = useQueryClient();
  const { accessMode, identity } = useAuth();
  const userId = accessMode === 'authenticated' ? identity?.userId : undefined;
  const previousUserRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const prev = previousUserRef.current;
    previousUserRef.current = userId;
    if (prev && prev !== userId) {
      queryClient.removeQueries({ queryKey: ['notifications'] });
    }
    if (!userId) return undefined;

    let burstTimer: number | null = null;
    const scheduleRefresh = () => {
      if (burstTimer !== null) return;
      burstTimer = window.setTimeout(() => {
        burstTimer = null;
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      }, 80);
    };

    const supabase = getSupabaseBrowserClient(config);
    const channel = supabase
      ? supabase
          .channel(`notifications:${userId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'notifications',
              filter: `recipient_user_id=eq.${userId}`,
            },
            scheduleRefresh,
          )
          .subscribe()
      : null;

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(BROADCAST_CHANNEL);
        bc.onmessage = (event: MessageEvent<{ userId?: string }>) => {
          if (event.data?.userId === userId) scheduleRefresh();
        };
      } catch {
        bc = null;
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') scheduleRefresh();
    };
    const onOnline = () => scheduleRefresh();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);

    return () => {
      if (burstTimer !== null) window.clearTimeout(burstTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      bc?.close();
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [config, queryClient, userId]);
}
