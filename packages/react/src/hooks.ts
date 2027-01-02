import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  type CollectionQueryOptions,
  type MutationOptions,
  type MutationResult,
  type PendingOperationRecord,
  type SdkConflictRecord,
  type SdkEventListener,
  type SdkEventType,
  type SdkLifecycleState,
  type StoredRecordEnvelope,
  type SyncClient,
  type SyncExecutionSummary,
} from '@synclab/sdk';
import { useSyncContextValue } from './provider.js';
import type { SyncStatusSnapshot } from './store.js';

export function useSyncClient(): SyncClient {
  return useSyncContextValue().client;
}

/**
 * Selector-based subscription to client status via `useSyncExternalStore` (`RCT-006`, `RCT-020`).
 */
export function useSyncStatus<TSelected = SyncStatusSnapshot>(
  selector?: (snapshot: SyncStatusSnapshot) => TSelected,
): TSelected {
  const { store } = useSyncContextValue();
  const getSelected = useCallback(
    () =>
      selector ? selector(store.getSnapshot()) : (store.getSnapshot() as unknown as TSelected),
    [store, selector],
  );
  const getServerSelected = useCallback(
    () =>
      selector
        ? selector(store.getServerSnapshot())
        : (store.getServerSnapshot() as unknown as TSelected),
    [store, selector],
  );
  return useSyncExternalStore(store.subscribe, getSelected, getServerSelected);
}

export function useSyncLifecycle(): SdkLifecycleState {
  return useSyncStatus((s) => s.lifecycle);
}

export type DerivedOfflineCapability =
  'local_ready' | 'initializing' | 'paused' | 'unavailable' | 'disposed';

/**
 * Derives local editing readiness honestly without equating browser hints to API reachability (`RCT-018`).
 */
export function useOfflineState(): {
  readonly state: DerivedOfflineCapability;
  readonly canEditLocally: boolean;
  readonly pendingCount: number;
} {
  const lifecycle = useSyncStatus((s) => s.lifecycle);
  const pendingCount = useSyncStatus((s) => s.pendingCount);

  if (lifecycle === 'disposed' || lifecycle === 'disposing') {
    return { state: 'disposed', canEditLocally: false, pendingCount: 0 };
  }
  if (lifecycle === 'created' || lifecycle === 'initializing') {
    return { state: 'initializing', canEditLocally: false, pendingCount };
  }
  if (lifecycle === 'failed') {
    return { state: 'unavailable', canEditLocally: false, pendingCount };
  }
  if (lifecycle === 'paused' || lifecycle === 'stopped') {
    return { state: 'paused', canEditLocally: true, pendingCount };
  }
  return { state: 'local_ready', canEditLocally: true, pendingCount };
}

/**
 * Subscribes safely to any typed SDK event with latest-ref callback semantics (`RCT-005`).
 */
export function useSyncEvent<T extends SdkEventType>(
  event: T,
  listener: SdkEventListener<T>,
): void {
  const { client } = useSyncContextValue();
  const listenerRef = useRef(listener);
  listenerRef.current = listener;

  useEffect(() => {
    return client.subscribe(event, (payload) => {
      listenerRef.current(payload);
    });
  }, [client, event]);
}

export function useSyncActions(): {
  readonly sync: (signal?: AbortSignal) => Promise<SyncExecutionSummary>;
  readonly push: (signal?: AbortSignal) => Promise<SyncExecutionSummary>;
  readonly pull: (signal?: AbortSignal) => Promise<SyncExecutionSummary>;
  readonly pause: () => void;
  readonly resume: () => Promise<void>;
} {
  const { client, store } = useSyncContextValue();

  return useMemo(
    () => ({
      sync: async (signal) => {
        const res = await client.sync(signal ? { signal } : undefined);
        await store.refresh();
        return res;
      },
      push: async (signal) => {
        const res = await client.push(signal ? { signal } : undefined);
        await store.refresh();
        return res;
      },
      pull: async (signal) => {
        const res = await client.pull(signal ? { signal } : undefined);
        await store.refresh();
        return res;
      },
      pause: () => client.pause(),
      resume: async () => {
        await client.resume();
        await store.refresh();
      },
    }),
    [client, store],
  );
}

export interface UseCollectionResult {
  readonly records: readonly StoredRecordEnvelope[];
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly refresh: () => Promise<void>;
}

/**
 * Observes a bounded collection reactively, updating only on matching collection events (`RCT-005`, `RCT-021`).
 */
export function useCollection(
  collectionName: string,
  options?: CollectionQueryOptions,
): UseCollectionResult {
  const { client } = useSyncContextValue();
  const lifecycle = useSyncLifecycle();
  const [records, setRecords] = useState<readonly StoredRecordEnvelope[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const mountedRef = useRef(true);

  const filterKey = options ? JSON.stringify(options) : '';

  const refresh = useCallback(async () => {
    if (lifecycle === 'created' || lifecycle === 'initializing' || lifecycle === 'disposed') {
      return;
    }
    try {
      const list = await client.collection(collectionName).list(options);
      if (mountedRef.current) {
        setRecords(list);
        setError(null);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err : new Error('Failed to load collection.'));
      }
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, collectionName, lifecycle, filterKey]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    const unsub = client.subscribe('operation', (evt) => {
      if (evt.collection === collectionName) {
        void refresh();
      }
    });
    const change = client.subscribe('change', (e) => {
      if (e.collection === collectionName) void refresh();
    });
    return () => {
      change();
      mountedRef.current = false;
      unsub();
    };
  }, [client, collectionName, refresh]);

  return { records: lifecycle === 'disposed' ? [] : records, isLoading, error, refresh };
}

export interface UseRecordResult {
  readonly record: StoredRecordEnvelope | null;
  readonly status: 'loading' | 'available' | 'missing' | 'deleted' | 'error';
  readonly error: Error | null;
}

export function useRecord(collectionName: string, recordId: string | null): UseRecordResult {
  const { client } = useSyncContextValue();
  const lifecycle = useSyncLifecycle();
  const [state, setState] = useState<UseRecordResult>({
    record: null,
    status: 'loading',
    error: null,
  });

  useEffect(() => {
    let active = true;
    if (!recordId) {
      setState({ record: null, status: 'missing', error: null });
      return () => {
        active = false;
      };
    }
    if (lifecycle === 'created' || lifecycle === 'initializing' || lifecycle === 'disposed') {
      return () => {
        active = false;
      };
    }

    const load = async () => {
      try {
        const rec = await client.collection(collectionName).get(recordId);
        if (!active) return;
        if (!rec) setState({ record: null, status: 'missing', error: null });
        else if (rec.deleted) setState({ record: rec, status: 'deleted', error: null });
        else setState({ record: rec, status: 'available', error: null });
      } catch (err) {
        if (!active) return;
        setState({
          record: null,
          status: 'error',
          error: err instanceof Error ? err : new Error('Failed to read record.'),
        });
      }
    };

    void load();
    const unsub = client.subscribe('operation', (evt) => {
      if (evt.collection === collectionName && evt.recordId === recordId) {
        void load();
      }
    });
    const change = client.subscribe('change', (e) => {
      if (e.collection === collectionName && e.recordId === recordId) void load();
    });
    return () => {
      change();
      active = false;
      unsub();
    };
  }, [client, collectionName, recordId, lifecycle]);

  return lifecycle === 'disposed' ? { record: null, status: 'missing', error: null } : state;
}

/**
 * Typed durable local mutation hook with in-flight duplicate-click protection (`RCT-012`, `RCT-014`).
 */
export function useMutation(collectionName: string): {
  readonly isPending: boolean;
  readonly lastResult: MutationResult | null;
  readonly error: Error | null;
  readonly create: (
    input: { readonly id: string } & Record<string, unknown>,
    options?: MutationOptions,
  ) => Promise<MutationResult>;
  readonly update: (
    id: string,
    changes: Record<string, unknown>,
    options?: MutationOptions,
  ) => Promise<MutationResult>;
  readonly remove: (id: string, options?: MutationOptions) => Promise<MutationResult>;
} {
  const { client, store } = useSyncContextValue();
  const [isPending, setIsPending] = useState(false);
  const [lastResult, setLastResult] = useState<MutationResult | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const inFlightRef = useRef(false);

  const run = useCallback(
    async (fn: () => Promise<MutationResult>): Promise<MutationResult> => {
      if (inFlightRef.current) {
        throw new Error('Mutation already in progress.');
      }
      inFlightRef.current = true;
      setIsPending(true);
      setError(null);
      try {
        const res = await fn();
        setLastResult(res);
        await store.refresh();
        return res;
      } catch (err) {
        const norm = err instanceof Error ? err : new Error('Mutation failed.');
        setError(norm);
        throw norm;
      } finally {
        inFlightRef.current = false;
        setIsPending(false);
      }
    },
    [store],
  );

  return useMemo(
    () => ({
      isPending,
      lastResult,
      error,
      create: (input, options) =>
        run(() => client.collection(collectionName).create(input, options)),
      update: (id, changes, options) =>
        run(() => client.collection(collectionName).update(id, changes, options)),
      remove: (id, options) => run(() => client.collection(collectionName).remove(id, options)),
    }),
    [client, collectionName, error, isPending, lastResult, run],
  );
}

export function usePendingOperations(): readonly PendingOperationRecord[] {
  const { client } = useSyncContextValue();
  const lifecycle = useSyncLifecycle();
  const pendingCount = useSyncStatus((s) => s.pendingCount);
  const [ops, setOps] = useState<readonly PendingOperationRecord[]>([]);

  useEffect(() => {
    let active = true;
    if (lifecycle === 'created' || lifecycle === 'initializing' || lifecycle === 'disposed') {
      return () => {
        active = false;
      };
    }
    void client
      .getPendingOperations()
      .then((list) => {
        if (active) setOps(list);
      })
      .catch(() => {
        if (active) setOps([]);
      });
    return () => {
      active = false;
    };
  }, [client, lifecycle, pendingCount]);

  return lifecycle === 'disposed' ? [] : ops;
}

export function useConflicts(): {
  readonly conflicts: readonly SdkConflictRecord[];
  readonly resolveConflict: (
    conflictId: string,
    resolvedData: Readonly<Record<string, unknown>>,
  ) => Promise<StoredRecordEnvelope>;
} {
  const { client, store } = useSyncContextValue();
  const lifecycle = useSyncLifecycle();
  const [conflicts, setConflicts] = useState<readonly SdkConflictRecord[]>([]);

  const reload = useCallback(async () => {
    if (lifecycle === 'created' || lifecycle === 'initializing' || lifecycle === 'disposed') return;
    try {
      const list = await client.conflicts.list();
      setConflicts(list);
    } catch {
      setConflicts([]);
    }
  }, [client, lifecycle]);

  useEffect(() => {
    void reload();
    return client.subscribe('conflict', () => {
      void reload();
    });
  }, [client, reload]);

  const resolveConflict = useCallback(
    async (conflictId: string, resolvedData: Readonly<Record<string, unknown>>) => {
      const res = await client.conflicts.resolve({ conflictId, resolvedData });
      await reload();
      await store.refresh();
      return res;
    },
    [client, reload, store],
  );

  return { conflicts: lifecycle === 'disposed' ? [] : conflicts, resolveConflict };
}

export interface HookCatalogEntry {
  readonly name: string;
  readonly signature: string;
  readonly description: string;
}

export const REACT_HOOK_REGISTRY: readonly HookCatalogEntry[] = [
  {
    name: 'useSyncClient',
    signature: 'useSyncClient(): SyncClient',
    description: 'Returns the scoped SDK client from the nearest <SyncProvider>.',
  },
  {
    name: 'useSyncStatus',
    signature: 'useSyncStatus<T>(selector?): T',
    description: 'Selective external-store subscription via useSyncExternalStore.',
  },
  {
    name: 'useSyncLifecycle',
    signature: 'useSyncLifecycle(): SdkLifecycleState',
    description: 'Observes client lifecycle state without unrelated re-renders.',
  },
  {
    name: 'useOfflineState',
    signature: 'useOfflineState(): { state, canEditLocally, pendingCount }',
    description: 'Derives honest local editing capability without fake API reachability.',
  },
  {
    name: 'useCollection',
    signature: 'useCollection(name, options?): UseCollectionResult',
    description: 'Observes bounded collection records with targeted invalidation.',
  },
  {
    name: 'useRecord',
    signature: 'useRecord(collection, id): UseRecordResult',
    description: 'Distinguishes loading, available, missing, deleted, and error states.',
  },
  {
    name: 'useMutation',
    signature: 'useMutation(collection): { create, update, remove, isPending }',
    description: 'Executes durable local mutations with in-flight duplicate guard.',
  },
  {
    name: 'useSyncActions',
    signature: 'useSyncActions(): { sync, push, pull, pause, resume }',
    description: 'Memoized synchronization actions delegating to @synclab/sdk.',
  },
  {
    name: 'usePendingOperations',
    signature: 'usePendingOperations(): readonly PendingOperationRecord[]',
    description: 'Lists persistent pending outbox operations for the active scope.',
  },
  {
    name: 'useConflicts',
    signature: 'useConflicts(): { conflicts, resolveConflict }',
    description: 'Observes conflict records and submits explicit validated resolutions.',
  },
  {
    name: 'useSyncEvent',
    signature: 'useSyncEvent(event, listener): void',
    description: 'Subscribes to typed SDK events with latest-ref callback stability.',
  },
];
