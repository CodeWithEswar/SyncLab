import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { RealtimeWakeupCoalescer } from '@synclab/core';
import {
  BoundedEventDeduplicator,
  computeReconnectBackoffMs,
  mapPostgresChangeToRealtimeEvent,
  type PostgresChangeVerb,
  type RealtimeConnectionState,
  type RealtimeSignalEnvelope,
} from '@synclab/permissions';
import { realtimeConnectionStore, type RealtimeConnectionStore } from './connection-store';
import { crossTabBus, type CrossTabRealtimeBus } from './cross-tab-bus';
import { resolveInvalidationsForEvent } from './invalidation-registry';

interface ManagedChannelEntry {
  readonly key: string;
  refCount: number;
  channel: RealtimeChannel | null;
  readonly buildChannel: () => RealtimeChannel | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  reconnectAttempt: number;
}

interface RealtimeHubDeps {
  readonly store: RealtimeConnectionStore;
  readonly bus: CrossTabRealtimeBus;
  readonly deduplicator: BoundedEventDeduplicator;
  readonly invalidateDebounceMs: number;
}

function mapSupabaseStatus(status: string): RealtimeConnectionState {
  switch (status) {
    case 'SUBSCRIBED':
      return 'connected';
    case 'CHANNEL_ERROR':
      return 'degraded';
    case 'TIMED_OUT':
      return 'reconnecting';
    case 'CLOSED':
      return 'idle';
    default:
      return 'connecting';
  }
}

/**
 * Shared singleton Realtime Hub coordinating:
 * - One Supabase Realtime client connection (never one per component).
 * - Reference-counted `user`, `workspace`, and `project` channel scopes.
 * - Cross-tab `BroadcastChannel` integration with loop prevention.
 * - Bounded TTL deduplication (`BoundedEventDeduplicator`).
 * - Burst coalescing (`80ms` UI invalidation + `@synclab/core` `RealtimeWakeupCoalescer`).
 * - Bounded exponential backoff with jitter on reconnect.
 * - Strict cleanup on unmount, scope switch, sign-out, or auth revocation.
 *
 * Never mutates SQLite records or acknowledges outbox operations directly.
 */
export class RealtimeHub {
  private readonly channels = new Map<string, ManagedChannelEntry>();
  private readonly pendingKeys = new Map<string, QueryKey>();
  private readonly syncListeners = new Set<(workspaceId: string, projectId: string) => void>();
  private readonly pendingSyncProjects = new Map<
    string,
    { workspaceId: string; projectId: string }
  >();
  private burstTimer: ReturnType<typeof setTimeout> | null = null;
  private busUnsubscribe: (() => void) | null = null;
  private activeClient: SupabaseClient | null = null;
  private activeQueryClient: QueryClient | null = null;
  private activeUserId: string | null = null;
  private readonly syncCoalescer: RealtimeWakeupCoalescer;
  private readonly deps: RealtimeHubDeps;

  constructor(deps?: Partial<RealtimeHubDeps>) {
    this.deps = {
      store: deps?.store ?? realtimeConnectionStore,
      bus: deps?.bus ?? crossTabBus,
      deduplicator: deps?.deduplicator ?? new BoundedEventDeduplicator(512, 30_000),
      invalidateDebounceMs: deps?.invalidateDebounceMs ?? 80,
    };
    this.syncCoalescer = new RealtimeWakeupCoalescer(async () => {
      const targets = Array.from(this.pendingSyncProjects.values());
      this.pendingSyncProjects.clear();
      for (const target of targets) {
        for (const listener of this.syncListeners) {
          listener(target.workspaceId, target.projectId);
        }
      }
    }, 150);
  }

  public get originTabId(): string {
    return this.deps.bus.tabId;
  }

  public attach(options: {
    readonly queryClient: QueryClient;
    readonly supabaseClient: SupabaseClient | null;
    readonly userId: string | null;
  }): void {
    const userChanged = this.activeUserId !== options.userId;
    if (userChanged && this.activeUserId !== null) {
      this.teardownAllChannels();
      this.deps.deduplicator.clear();
      this.pendingKeys.clear();
      this.pendingSyncProjects.clear();
    }

    this.activeQueryClient = options.queryClient;
    this.activeClient = options.supabaseClient;
    this.activeUserId = options.userId;

    this.deps.bus.ensureConnected(options.userId);
    if (!this.busUnsubscribe) {
      this.busUnsubscribe = this.deps.bus.subscribe((signal) => {
        this.handleSignal(signal, 'cross-tab');
      });
    }

    if (!options.userId) {
      this.teardownAllChannels();
      this.deps.store.setGlobalState('idle');
    }
  }

  public onSyncWakeup(listener: (workspaceId: string, projectId: string) => void): () => void {
    this.syncListeners.add(listener);
    return () => {
      this.syncListeners.delete(listener);
    };
  }

  public handleSignal(
    signal: RealtimeSignalEnvelope,
    source: 'supabase' | 'cross-tab' | 'local',
  ): void {
    if (!this.activeUserId) {
      this.deps.store.recordDroppedEvent();
      return;
    }

    if (!this.deps.deduplicator.accept(signal.eventId)) {
      this.deps.store.recordDuplicate();
      return;
    }

    this.deps.store.recordEvent(signal.occurredAt);

    // Clear caches immediately on cross-tab sign-out / auth revocation signal.
    if (signal.eventType === 'auth.session.changed') {
      this.teardownAllChannels();
      this.activeQueryClient?.clear();
      this.deps.store.setGlobalState('unauthorized');
      return;
    }

    const resolution = resolveInvalidationsForEvent(signal, this.activeUserId);

    if (resolution.wakesSync && signal.workspaceId && signal.projectId) {
      const targetKey = `${signal.workspaceId}:${signal.projectId}`;
      this.pendingSyncProjects.set(targetKey, {
        workspaceId: signal.workspaceId,
        projectId: signal.projectId,
      });
      this.syncCoalescer.notify();
    }

    if (resolution.triggersAccessRevalidation) {
      this.deps.store.setGlobalState('reconnecting');
    }

    for (const key of resolution.queryKeys) {
      this.pendingKeys.set(JSON.stringify(key), key);
    }

    this.scheduleFlush();

    // Only rebroadcast Supabase-origin signals? NO — never rebroadcast to avoid loops;
    // every tab already holds its own filtered subscription or originates local mutations.
    void source;
  }

  public reconcileActiveScopes(): void {
    if (!this.activeQueryClient || !this.activeUserId) return;
    // Coalesce visibility/online reconciliation to authoritative refetches for active scopes.
    for (const entry of this.channels.values()) {
      if (entry.key.startsWith('user:')) {
        this.pendingKeys.set('["notifications"]', ['notifications']);
        this.pendingKeys.set(JSON.stringify(['workspaces', this.activeUserId]), [
          'workspaces',
          this.activeUserId,
        ]);
      } else if (entry.key.startsWith('workspace:')) {
        const workspaceId = entry.key.slice('workspace:'.length);
        this.pendingKeys.set(JSON.stringify(['workspace', this.activeUserId]), [
          'workspace',
          this.activeUserId,
        ]);
        this.pendingKeys.set(JSON.stringify(['projects', this.activeUserId, workspaceId]), [
          'projects',
          this.activeUserId,
          workspaceId,
        ]);
        this.pendingKeys.set(JSON.stringify(['members', this.activeUserId, workspaceId]), [
          'members',
          this.activeUserId,
          workspaceId,
        ]);
      } else if (entry.key.startsWith('project:')) {
        const [, workspaceId, projectId] = entry.key.split(':');
        if (workspaceId && projectId) {
          this.pendingKeys.set(
            JSON.stringify(['device-registry', this.activeUserId, workspaceId, projectId]),
            ['device-registry', this.activeUserId, workspaceId, projectId],
          );
          this.pendingKeys.set(
            JSON.stringify(['project-summary', this.activeUserId, workspaceId, projectId]),
            ['project-summary', this.activeUserId, workspaceId, projectId],
          );
          this.pendingKeys.set(
            JSON.stringify(['sync-change-log', this.activeUserId, workspaceId, projectId]),
            ['sync-change-log', this.activeUserId, workspaceId, projectId],
          );
        }
      }
    }
    this.scheduleFlush();
  }

  public acquireUserScope(userId: string): () => void {
    const key = `user:${userId}`;
    return this.acquireScope(key, () => {
      const client = this.activeClient;
      if (!client) return null;
      const ch = client.channel(key);
      this.bindPostgres(ch, 'notifications', `recipient_user_id=eq.${userId}`, {
        scopeUserId: userId,
      });
      this.bindPostgres(ch, 'profiles', `id=eq.${userId}`, { scopeUserId: userId });
      this.bindPostgres(ch, 'workspace_members', `user_id=eq.${userId}`, { scopeUserId: userId });
      return ch.subscribe((status) => this.handleChannelStatus(key, status));
    });
  }

  public acquireWorkspaceScope(workspaceId: string): () => void {
    const key = `workspace:${workspaceId}`;
    return this.acquireScope(key, () => {
      const client = this.activeClient;
      if (!client) return null;
      const ch = client.channel(key);
      this.bindPostgres(ch, 'workspaces', `id=eq.${workspaceId}`, {
        scopeWorkspaceId: workspaceId,
      });
      this.bindPostgres(ch, 'workspace_members', `workspace_id=eq.${workspaceId}`, {
        scopeWorkspaceId: workspaceId,
      });
      this.bindPostgres(ch, 'workspace_invitations', `workspace_id=eq.${workspaceId}`, {
        scopeWorkspaceId: workspaceId,
      });
      this.bindPostgres(ch, 'projects', `workspace_id=eq.${workspaceId}`, {
        scopeWorkspaceId: workspaceId,
      });
      this.bindPostgres(ch, 'workspace_settings', `workspace_id=eq.${workspaceId}`, {
        scopeWorkspaceId: workspaceId,
      });
      this.bindPostgres(ch, 'workspace_audit_events', `workspace_id=eq.${workspaceId}`, {
        scopeWorkspaceId: workspaceId,
      });
      return ch.subscribe((status) => this.handleChannelStatus(key, status));
    });
  }

  public acquireProjectScope(workspaceId: string, projectId: string): () => void {
    const key = `project:${workspaceId}:${projectId}`;
    return this.acquireScope(key, () => {
      const client = this.activeClient;
      if (!client) return null;
      const ch = client.channel(key);
      const scope = { scopeWorkspaceId: workspaceId, scopeProjectId: projectId };
      this.bindPostgres(ch, 'collections', `project_id=eq.${projectId}`, scope);
      this.bindPostgres(ch, 'devices', `project_id=eq.${projectId}`, scope);
      this.bindPostgres(ch, 'operation_receipts', `project_id=eq.${projectId}`, scope);
      this.bindPostgres(ch, 'change_log', `project_id=eq.${projectId}`, scope);
      this.bindPostgres(ch, 'sync_checkpoints', `project_id=eq.${projectId}`, scope);
      this.bindPostgres(ch, 'sync_conflicts', `project_id=eq.${projectId}`, scope);
      this.bindPostgres(ch, 'simulation_sessions', `project_id=eq.${projectId}`, scope);
      this.bindPostgres(ch, 'simulation_runs', `project_id=eq.${projectId}`, scope);
      this.bindPostgres(ch, 'project_settings', `project_id=eq.${projectId}`, scope);
      return ch.subscribe((status) => this.handleChannelStatus(key, status));
    });
  }

  public getActiveChannelCount(): number {
    return this.channels.size;
  }

  public teardownAllChannels(): void {
    for (const entry of this.channels.values()) {
      if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
      if (this.activeClient && entry.channel) {
        void this.activeClient.removeChannel(entry.channel);
      }
      this.deps.store.removeChannel(entry.key);
    }
    this.channels.clear();
  }

  public dispose(): void {
    if (this.burstTimer) {
      clearTimeout(this.burstTimer);
      this.burstTimer = null;
    }
    this.syncCoalescer.dispose();
    this.teardownAllChannels();
    this.busUnsubscribe?.();
    this.busUnsubscribe = null;
    this.deps.bus.close();
    this.pendingKeys.clear();
    this.pendingSyncProjects.clear();
    this.activeUserId = null;
    this.activeClient = null;
    this.activeQueryClient = null;
  }

  private acquireScope(key: string, buildChannel: () => RealtimeChannel | null): () => void {
    const existing = this.channels.get(key);
    if (existing) {
      existing.refCount += 1;
    } else {
      this.deps.store.setChannelState(key, this.activeClient ? 'connecting' : 'offline');
      const entry: ManagedChannelEntry = {
        key,
        refCount: 1,
        channel: null,
        buildChannel,
        reconnectTimer: null,
        reconnectAttempt: 0,
      };
      // Register entry BEFORE invoking buildChannel() so synchronous SUBSCRIBED
      // callbacks immediately update connection state.
      this.channels.set(key, entry);
      entry.channel = buildChannel();
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const current = this.channels.get(key);
      if (!current) return;
      if (current.refCount <= 1) {
        if (current.reconnectTimer) clearTimeout(current.reconnectTimer);
        if (this.activeClient && current.channel) {
          void this.activeClient.removeChannel(current.channel);
        }
        this.channels.delete(key);
        this.deps.store.removeChannel(key);
      } else {
        this.channels.set(key, { ...current, refCount: current.refCount - 1 });
      }
    };
  }

  private bindPostgres(
    channel: RealtimeChannel,
    table: string,
    filter: string,
    scope: {
      readonly scopeUserId?: string;
      readonly scopeWorkspaceId?: string;
      readonly scopeProjectId?: string;
    },
  ): void {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter },
      (payload: {
        eventType?: string;
        new?: Record<string, unknown>;
        old?: Record<string, unknown>;
        commit_timestamp?: string;
      }) => {
        const verb = (payload.eventType ?? 'UPDATE').toUpperCase() as PostgresChangeVerb;
        const envelope = mapPostgresChangeToRealtimeEvent({
          table,
          eventType: verb === 'INSERT' || verb === 'DELETE' ? verb : 'UPDATE',
          newRow: payload.new ?? null,
          oldRow: payload.old ?? null,
          ...(payload.commit_timestamp ? { commitTimestamp: payload.commit_timestamp } : {}),
          ...(scope.scopeUserId ? { scopeUserId: scope.scopeUserId } : {}),
          ...(scope.scopeWorkspaceId ? { scopeWorkspaceId: scope.scopeWorkspaceId } : {}),
          ...(scope.scopeProjectId ? { scopeProjectId: scope.scopeProjectId } : {}),
          originTabId: this.deps.bus.tabId,
        });
        if (envelope) {
          this.handleSignal(envelope, 'supabase');
        }
      },
    );
  }

  private handleChannelStatus(key: string, status: string): void {
    const entry = this.channels.get(key);
    if (!entry) return;
    const mapped = mapSupabaseStatus(status);
    this.deps.store.setChannelState(key, mapped);

    if (mapped === 'connected') {
      entry.reconnectAttempt = 0;
      if (entry.reconnectTimer) {
        clearTimeout(entry.reconnectTimer);
        entry.reconnectTimer = null;
      }
      return;
    }

    if ((mapped === 'degraded' || mapped === 'reconnecting') && !entry.reconnectTimer) {
      const delay = computeReconnectBackoffMs(entry.reconnectAttempt);
      entry.reconnectAttempt += 1;
      this.deps.store.recordReconnectAttempt();
      entry.reconnectTimer = setTimeout(() => {
        entry.reconnectTimer = null;
        const latest = this.channels.get(key);
        if (!latest || !this.activeClient) return;
        if (latest.channel) {
          void this.activeClient.removeChannel(latest.channel);
        }
        const nextChannel = latest.buildChannel();
        this.channels.set(key, { ...latest, channel: nextChannel });
        this.reconcileActiveScopes();
      }, delay);
    }
  }

  private scheduleFlush(): void {
    if (this.burstTimer !== null) return;
    this.burstTimer = setTimeout(() => {
      this.burstTimer = null;
      const client = this.activeQueryClient;
      if (!client || this.pendingKeys.size === 0) return;
      const batch = Array.from(this.pendingKeys.values());
      this.pendingKeys.clear();
      for (const queryKey of batch) {
        void client.invalidateQueries({ queryKey });
      }
      this.deps.store.recordInvalidation(batch.length);
    }, this.deps.invalidateDebounceMs);
  }
}

export const realtimeHub = new RealtimeHub();
