import type { SdkLifecycleState, SyncClient } from '@synclab/sdk';

export const REACT_SDK_VERSION = '0.1.0-alpha.1' as const;

export interface SyncStatusSnapshot {
  readonly lifecycle: SdkLifecycleState;
  readonly pendingCount: number;
  readonly checkpoint: string | null;
  readonly version: number;
}

export const SERVER_SYNC_SNAPSHOT: SyncStatusSnapshot = Object.freeze({
  lifecycle: 'created',
  pendingCount: 0,
  checkpoint: null,
  version: 0,
});

export interface SyncExternalStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): SyncStatusSnapshot;
  getServerSnapshot(): SyncStatusSnapshot;
  getSubscriberCount(): number;
  refresh(): Promise<void>;
}

/**
 * Reference-counted external store wrapping a single `@synclab/sdk` client (`RCT-005`, `RCT-006`).
 * Guarantees referentially stable snapshots until underlying state changes and SSR-safe defaults.
 */
export function createSyncExternalStore(client: SyncClient): SyncExternalStore {
  let snapshot: SyncStatusSnapshot = SERVER_SYNC_SNAPSHOT;
  const listeners = new Set<() => void>();
  let sdkUnsub: (() => void) | null = null;
  let version = 0;

  const commitSnapshot = (
    nextLifecycle: SdkLifecycleState,
    nextPending: number,
    nextCheckpoint: string | null,
  ) => {
    if (
      snapshot.lifecycle === nextLifecycle &&
      snapshot.pendingCount === nextPending &&
      snapshot.checkpoint === nextCheckpoint
    ) {
      return;
    }
    version += 1;
    snapshot = Object.freeze({
      lifecycle: nextLifecycle,
      pendingCount: nextPending,
      checkpoint: nextCheckpoint,
      version,
    });
    for (const listener of listeners) {
      listener();
    }
  };

  const ensureSdkSubscription = () => {
    if (sdkUnsub) return;
    sdkUnsub = client.subscribe('status', (evt) => {
      commitSnapshot(evt.lifecycle, evt.pendingCount, evt.checkpoint);
    });
  };

  const releaseSdkSubscriptionIfIdle = () => {
    if (listeners.size === 0 && sdkUnsub) {
      sdkUnsub();
      sdkUnsub = null;
    }
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      ensureSdkSubscription();
      return () => {
        listeners.delete(listener);
        releaseSdkSubscriptionIfIdle();
      };
    },
    getSnapshot() {
      return snapshot;
    },
    getServerSnapshot() {
      return SERVER_SYNC_SNAPSHOT;
    },
    getSubscriberCount() {
      return listeners.size;
    },
    async refresh() {
      const status = await client.getStatus();
      commitSnapshot(status.lifecycle, status.pendingCount, status.checkpoint);
    },
  };
}

export type SubscriptionStrategy = 'global_context' | 'selective';

export interface SubscriptionModelState {
  readonly strategy: SubscriptionStrategy;
  readonly eventCount: number;
  readonly taskListRenders: number;
  readonly pendingBadgeRenders: number;
  readonly networkIndicatorRenders: number;
  readonly settingsPanelRenders: number;
}

export function createInitialSubscriptionModel(
  strategy: SubscriptionStrategy,
): SubscriptionModelState {
  return {
    strategy,
    eventCount: 0,
    taskListRenders: 0,
    pendingBadgeRenders: 0,
    networkIndicatorRenders: 0,
    settingsPanelRenders: 0,
  };
}

/**
 * Pure educational model illustrating Global Context vs Selective Subscriptions (Phase 33 Section 6).
 * Explicitly NOT a measured React Profiler benchmark.
 */
export function applySubscriptionModelEvent(
  state: SubscriptionModelState,
  event: 'create_task' | 'go_offline' | 'ack_tasks',
): SubscriptionModelState {
  const isGlobal = state.strategy === 'global_context';
  return {
    ...state,
    eventCount: state.eventCount + 1,
    taskListRenders:
      state.taskListRenders +
      (isGlobal || event === 'create_task' || event === 'ack_tasks' ? 1 : 0),
    pendingBadgeRenders:
      state.pendingBadgeRenders +
      (isGlobal || event === 'create_task' || event === 'ack_tasks' ? 1 : 0),
    networkIndicatorRenders:
      state.networkIndicatorRenders + (isGlobal || event === 'go_offline' ? 1 : 0),
    settingsPanelRenders: state.settingsPanelRenders + (isGlobal ? 1 : 0),
  };
}
