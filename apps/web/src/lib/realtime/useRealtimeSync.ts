import { useEffect, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { WebConfig } from '../../env';
import { getSupabaseBrowserClient } from '../supabase/client';
import { useAuth } from '../../features/auth/providers/AuthProvider';
import { realtimeConnectionStore, type RealtimeMetricsSnapshot } from './connection-store';
import { realtimeHub } from './realtime-hub';

/**
 * Mount once at the root authenticated shell (`ApplicationShell`).
 * Attaches the shared Supabase client, opens the single ref-counted `user`
 * scope channel, connects cross-tab `BroadcastChannel`, and reconciles active
 * scopes when the tab regains visibility or network connectivity.
 */
export function useGlobalRealtimeSync(config: WebConfig): void {
  const queryClient = useQueryClient();
  const { accessMode, identity } = useAuth();
  const userId = accessMode === 'authenticated' ? (identity?.userId ?? null) : null;

  useEffect(() => {
    const supabaseClient = userId ? getSupabaseBrowserClient(config) : null;
    realtimeHub.attach({ queryClient, supabaseClient, userId });

    if (!userId) return undefined;

    const releaseUserScope = realtimeHub.acquireUserScope(userId);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        realtimeHub.reconcileActiveScopes();
      }
    };
    const onOnline = () => {
      realtimeHub.reconcileActiveScopes();
    };
    const onOffline = () => {
      realtimeConnectionStore.setGlobalState('offline');
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      releaseUserScope();
    };
  }, [config, queryClient, userId]);
}

/**
 * Ref-counted workspace-scoped realtime subscription mounted in
 * `WorkspaceDetailsShell`. Cleans up automatically on unmount or workspace switch.
 */
export function useWorkspaceRealtimeScope(
  config: WebConfig,
  workspaceId: string | undefined,
): void {
  const queryClient = useQueryClient();
  const { accessMode, identity } = useAuth();
  const userId = accessMode === 'authenticated' ? (identity?.userId ?? null) : null;

  useEffect(() => {
    if (!userId || !workspaceId) return undefined;
    realtimeHub.attach({
      queryClient,
      supabaseClient: getSupabaseBrowserClient(config),
      userId,
    });
    return realtimeHub.acquireWorkspaceScope(workspaceId);
  }, [config, queryClient, userId, workspaceId]);
}

/**
 * Ref-counted project-scoped realtime subscription mounted in
 * `ProjectDetailsShell`. Automatically refreshes Data Foundation, Devices,
 * Push Sync, Conflicts, Simulations, Settings, and Topology consumers.
 */
export function useProjectRealtimeScope(
  config: WebConfig,
  workspaceId: string | undefined,
  projectId: string | undefined,
): void {
  const queryClient = useQueryClient();
  const { accessMode, identity } = useAuth();
  const userId = accessMode === 'authenticated' ? (identity?.userId ?? null) : null;

  useEffect(() => {
    if (!userId || !workspaceId || !projectId) return undefined;
    realtimeHub.attach({
      queryClient,
      supabaseClient: getSupabaseBrowserClient(config),
      userId,
    });
    return realtimeHub.acquireProjectScope(workspaceId, projectId);
  }, [config, projectId, queryClient, userId, workspaceId]);
}

/**
 * Reactive hook exposing actual Realtime transport health and diagnostics.
 */
export function useRealtimeConnectionSnapshot(): RealtimeMetricsSnapshot {
  return useSyncExternalStore(
    realtimeConnectionStore.subscribe,
    realtimeConnectionStore.getSnapshot,
    realtimeConnectionStore.getSnapshot,
  );
}
