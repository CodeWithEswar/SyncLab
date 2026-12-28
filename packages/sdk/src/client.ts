import { computeRecordFingerprint, sha256HexUtf8 } from '@synclab/algorithms';
import { canonicalizeJson } from '@synclab/protocol';
import type { z } from 'zod';
import {
  clientScopeSchema,
  type AdapterCapabilities,
  type CollectionDefinition,
  type CollectionQueryOptions,
  type MutationOutcomeStatus,
  type PendingOperationRecord,
  type PluginSnapshot,
  type SdkConflictRecord,
  type SdkEventListener,
  type SdkEventMap,
  type SdkEventType,
  type SdkLifecycleState,
  type StorageScope,
  type StoredRecordEnvelope,
  type SyncClientConfig,
} from './contracts.js';
import { SDK_VERSION, SdkError } from './errors.js';
import { PluginHost } from './plugins.js';

export interface MutationOptions {
  readonly operationId?: string;
  readonly expectedRevision?: number;
  readonly signal?: AbortSignal;
}

export interface MutationResult {
  readonly operationId: string;
  readonly collection: string;
  readonly recordId: string;
  readonly revision: number;
  readonly status: MutationOutcomeStatus;
  readonly duplicate: boolean;
}

export interface SyncExecutionSummary {
  readonly pushedCount: number;
  readonly acknowledgedCount: number;
  readonly conflictedCount: number;
  readonly rejectedCount: number;
  readonly unknownCount: number;
  readonly pulledCount: number;
  readonly checkpoint: string | null;
}

export interface CollectionManifest {
  readonly collection: string;
  readonly recordCount: number;
  readonly digestHex: string;
}

export interface SyncClientStatus {
  readonly sdkVersion: string;
  readonly lifecycle: SdkLifecycleState;
  readonly scope: StorageScope;
  readonly storageAdapterId: string;
  readonly durablePersistence: boolean;
  readonly pendingCount: number;
  readonly openConflictsCount: number;
  readonly checkpoint: string | null;
  readonly activeSubscriptions: number;
  readonly plugins: readonly PluginSnapshot[];
}

type InferRecord<TDef extends CollectionDefinition> = z.infer<TDef['schema']>;
type CollectionByName<
  TCollections extends readonly CollectionDefinition[],
  TName extends TCollections[number]['name'],
> = Extract<TCollections[number], { readonly name: TName }>;

export interface TypedCollectionHandle<TRecord extends { readonly id: string }> {
  readonly name: string;
  get(id: string): Promise<StoredRecordEnvelope | null>;
  list(options?: CollectionQueryOptions): Promise<readonly StoredRecordEnvelope[]>;
  create(input: TRecord, options?: MutationOptions): Promise<MutationResult>;
  update(
    id: string,
    changes: Partial<Omit<TRecord, 'id'>>,
    options?: MutationOptions,
  ): Promise<MutationResult>;
  remove(id: string, options?: MutationOptions): Promise<MutationResult>;
  subscribe(listener: (event: SdkEventMap['operation']) => void): () => void;
}

export interface SyncClient<
  TCollections extends readonly CollectionDefinition[] = readonly CollectionDefinition[],
> {
  initialize(): Promise<void>;
  start(): Promise<void>;
  pause(): void;
  resume(): Promise<void>;
  stop(): void;
  dispose(): Promise<void>;
  getStatus(): Promise<SyncClientStatus>;
  getDiagnostics(): Promise<SyncClientStatus>;
  getPendingOperations(): Promise<readonly PendingOperationRecord[]>;
  collection<TName extends TCollections[number]['name']>(
    name: TName,
  ): TypedCollectionHandle<InferRecord<CollectionByName<TCollections, TName>>>;
  sync(options?: { readonly signal?: AbortSignal }): Promise<SyncExecutionSummary>;
  push(options?: { readonly signal?: AbortSignal }): Promise<SyncExecutionSummary>;
  pull(options?: { readonly signal?: AbortSignal }): Promise<SyncExecutionSummary>;
  subscribe<T extends SdkEventType>(event: T, listener: SdkEventListener<T>): () => void;
  readonly conflicts: {
    list(): Promise<readonly SdkConflictRecord[]>;
    get(conflictId: string): Promise<SdkConflictRecord | null>;
    resolve(input: {
      readonly conflictId: string;
      readonly resolvedData: Readonly<Record<string, unknown>>;
    }): Promise<StoredRecordEnvelope>;
  };
  readonly consistency: {
    createManifest(collectionName: TCollections[number]['name']): Promise<CollectionManifest>;
  };
}

function makeUuidLike(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Creates an isolated, framework-independent SyncLab SDK client (`SDK-001`–`012`).
 * - Zero global mutable singleton (`SDK-010`).
 * - Zero side effects or browser-global access on import (SSR-safe).
 * - Never silently falls back from durable storage to memory (`SDK-018`).
 */
export function createSyncClient<const TCollections extends readonly CollectionDefinition[]>(
  config: SyncClientConfig<TCollections>,
): SyncClient<TCollections> {
  const scopeParsed = clientScopeSchema.safeParse({
    workspaceId: config.workspaceId,
    projectId: config.projectId,
    replicaId: config.replicaId,
    accountId: config.accountId ?? null,
  });
  if (!scopeParsed.success) {
    throw new SdkError({
      code: 'CONFIGURATION_INVALID',
      message: 'Invalid SDK scope configuration.',
      safeDetails: { issueCount: scopeParsed.error.issues.length },
    });
  }

  let scope: StorageScope = scopeParsed.data;
  const maxQueryLimit = Math.max(1, Math.min(500, Math.floor(config.maxQueryLimit ?? 100)));
  const collectionMap = new Map<string, CollectionDefinition>();
  for (const col of config.collections) {
    if (collectionMap.has(col.name)) {
      throw new SdkError({
        code: 'CONFIGURATION_INVALID',
        message: `Duplicate collection definition "${col.name}".`,
      });
    }
    collectionMap.set(col.name, col);
  }

  const pluginHost = new PluginHost();
  for (const plugin of config.plugins ?? []) {
    pluginHost.register(plugin);
  }

  let lifecycle: SdkLifecycleState = 'created';
  let executionGeneration = 0;
  let initPromise: Promise<void> | null = null;
  let disposePromise: Promise<void> | null = null;
  let activeSyncPromise: Promise<SyncExecutionSummary> | null = null;
  let authUnsub: (() => void) | null = null;

  const listeners: { [K in SdkEventType]: Set<SdkEventListener<K>> } = {
    status: new Set(),
    operation: new Set(),
    conflict: new Set(),
    error: new Set(),
  };

  function emit<T extends SdkEventType>(event: T, payload: SdkEventMap[T]): void {
    for (const listener of listeners[event]) {
      try {
        listener(payload);
      } catch {
        // Isolate subscriber exceptions so core execution continues cleanly.
      }
    }
  }

  function countSubscriptions(): number {
    return (
      listeners.status.size +
      listeners.operation.size +
      listeners.conflict.size +
      listeners.error.size
    );
  }

  function assertUsable(allowReady = true): void {
    if (lifecycle === 'disposed' || lifecycle === 'disposing') {
      throw new SdkError({ code: 'CLIENT_DISPOSED', message: 'SyncClient has been disposed.' });
    }
    const ok =
      lifecycle === 'running' ||
      lifecycle === 'paused' ||
      lifecycle === 'stopped' ||
      lifecycle === 'degraded' ||
      (allowReady && lifecycle === 'ready');
    if (!ok) {
      throw new SdkError({
        code: 'CLIENT_NOT_INITIALIZED',
        message: `SyncClient is in "${lifecycle}" state. Call initialize() first.`,
      });
    }
  }

  async function emitStatus(): Promise<void> {
    if (lifecycle === 'disposed') return;
    const pending = await config.storage.listPendingOperations();
    const checkpoint = await config.storage.getCheckpoint();
    emit('status', { lifecycle, pendingCount: pending.length, checkpoint });
  }

  async function initialize(): Promise<void> {
    if (lifecycle === 'disposed' || lifecycle === 'disposing') {
      throw new SdkError({ code: 'CLIENT_DISPOSED', message: 'SyncClient has been disposed.' });
    }
    if (lifecycle !== 'created' && lifecycle !== 'failed') return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      lifecycle = 'initializing';
      try {
        const required: readonly (keyof AdapterCapabilities)[] = config.requiredCapabilities ?? [];
        for (const cap of required) {
          if (!config.storage.capabilities[cap]) {
            throw new SdkError({
              code: 'STORAGE_CAPABILITY_MISSING',
              message: `Storage adapter "${config.storage.adapterId}" lacks required capability "${cap}".`,
              safeDetails: { adapterId: config.storage.adapterId, missingCapability: cap },
            });
          }
        }

        await config.storage.initialize(scope);

        if (config.auth?.subscribe) {
          authUnsub = config.auth.subscribe((next) => {
            if (next.accountId !== scope.accountId) {
              // Fence any in-flight responses from the previous account immediately (SDK-009).
              executionGeneration += 1;
              scope = { ...scope, accountId: next.accountId };
            }
          });
        }

        await pluginHost.activateAll({
          scope,
          sdkVersion: SDK_VERSION,
          subscribe,
        });

        lifecycle = 'ready';
        await emitStatus();
      } catch (err) {
        lifecycle = 'failed';
        const sdkErr =
          err instanceof SdkError
            ? err
            : new SdkError({
                code: 'STORAGE_UNAVAILABLE',
                message: err instanceof Error ? err.message : 'Initialization failed.',
              });
        emit('error', {
          code: sdkErr.code,
          message: sdkErr.message,
          correlationId: sdkErr.correlationId,
        });
        throw sdkErr;
      } finally {
        initPromise = null;
      }
    })();

    return initPromise;
  }

  async function start(): Promise<void> {
    assertUsable();
    lifecycle = 'running';
    await emitStatus();
  }

  function pause(): void {
    assertUsable();
    lifecycle = 'paused';
    void emitStatus();
  }

  async function resume(): Promise<void> {
    assertUsable();
    lifecycle = 'running';
    await emitStatus();
  }

  function stop(): void {
    if (lifecycle === 'disposed' || lifecycle === 'disposing' || lifecycle === 'created') return;
    lifecycle = 'stopped';
    void emitStatus();
  }

  async function dispose(): Promise<void> {
    if (lifecycle === 'disposed') return;
    if (disposePromise) return disposePromise;

    disposePromise = (async () => {
      lifecycle = 'disposing';
      executionGeneration += 1;
      authUnsub?.();
      authUnsub = null;
      await pluginHost.disposeAll();
      await config.storage.dispose();
      listeners.status.clear();
      listeners.operation.clear();
      listeners.conflict.clear();
      listeners.error.clear();
      lifecycle = 'disposed';
    })();

    return disposePromise;
  }

  function subscribe<T extends SdkEventType>(event: T, listener: SdkEventListener<T>): () => void {
    if (lifecycle === 'disposed') return () => undefined;
    listeners[event].add(listener);
    return () => {
      listeners[event].delete(listener);
    };
  }

  function collection<TName extends TCollections[number]['name']>(
    name: TName,
  ): TypedCollectionHandle<InferRecord<CollectionByName<TCollections, TName>>> {
    const def = collectionMap.get(name);
    if (!def) {
      throw new SdkError({
        code: 'VALIDATION_FAILED',
        message: `Collection "${name}" is not registered on this SyncClient.`,
      });
    }

    async function commitMutation(input: {
      readonly recordId: string;
      readonly opType: 'create' | 'update' | 'remove';
      readonly data: Readonly<Record<string, unknown>> | null;
      readonly baseRevision: number;
      readonly options?: MutationOptions | undefined;
    }): Promise<MutationResult> {
      assertUsable();
      if (input.options?.signal?.aborted) {
        throw new SdkError({
          code: 'OPERATION_CANCELLED',
          message: 'Mutation cancelled before local commit.',
        });
      }

      const operationId = input.options?.operationId ?? makeUuidLike();
      const nextRevision = input.baseRevision + 1;
      const now = new Date().toISOString();
      const fingerprint = await sha256HexUtf8(
        canonicalizeJson({
          operationId,
          collection: name,
          recordId: input.recordId,
          opType: input.opType,
          baseRevision: input.baseRevision,
          payload: input.data,
        }),
      );

      const record: StoredRecordEnvelope = {
        id: input.recordId,
        collection: name,
        data: input.data ?? {},
        revision: nextRevision,
        deleted: input.opType === 'remove',
        updatedAt: now,
      };
      const operation: PendingOperationRecord = {
        operationId,
        idempotencyKey: operationId,
        collection: name,
        recordId: input.recordId,
        opType: input.opType,
        baseRevision: input.baseRevision,
        nextRevision,
        payload: input.data,
        fingerprint,
        status: 'pending_sync',
        createdAt: now,
        attempts: 0,
      };

      const { duplicate } = await config.storage.applyAtomicMutation({ record, operation });
      emit('operation', {
        operationId,
        collection: name,
        recordId: input.recordId,
        status: 'pending_sync',
      });
      await emitStatus();

      return {
        operationId,
        collection: name,
        recordId: input.recordId,
        revision: nextRevision,
        status: 'pending_sync',
        duplicate,
      };
    }

    return {
      name,
      async get(id) {
        assertUsable();
        return config.storage.get(name, id);
      },
      async list(options) {
        assertUsable();
        const requested = options?.limit ?? maxQueryLimit;
        if (requested > maxQueryLimit) {
          throw new SdkError({
            code: 'RESOURCE_LIMIT_EXCEEDED',
            message: `Query limit (${requested}) exceeds maxQueryLimit (${maxQueryLimit}).`,
          });
        }
        return config.storage.list(name, { ...options, limit: requested });
      },
      async create(rawInput, options) {
        assertUsable();
        const parsed = def.schema.safeParse(rawInput);
        if (!parsed.success) {
          throw new SdkError({
            code: 'VALIDATION_FAILED',
            message: `Invalid payload for collection "${name}".`,
            safeDetails: { issueCount: parsed.error.issues.length },
          });
        }
        return commitMutation({
          recordId: parsed.data.id,
          opType: 'create',
          data: parsed.data,
          baseRevision: 0,
          options,
        });
      },
      async update(id, changes, options) {
        assertUsable();
        const existing = await config.storage.get(name, id);
        if (!existing || existing.deleted) {
          throw new SdkError({
            code: 'VALIDATION_FAILED',
            message: `Record "${id}" not found in collection "${name}".`,
          });
        }
        if (
          options?.expectedRevision !== undefined &&
          options.expectedRevision !== existing.revision
        ) {
          throw new SdkError({
            code: 'REVISION_CONFLICT',
            message: `Expected revision ${options.expectedRevision}, found ${existing.revision}.`,
          });
        }
        const merged = { ...existing.data, ...changes, id };
        const parsed = def.schema.safeParse(merged);
        if (!parsed.success) {
          throw new SdkError({
            code: 'VALIDATION_FAILED',
            message: `Updated payload for "${name}" failed schema validation.`,
          });
        }
        return commitMutation({
          recordId: id,
          opType: 'update',
          data: parsed.data,
          baseRevision: existing.revision,
          options,
        });
      },
      async remove(id, options) {
        assertUsable();
        const existing = await config.storage.get(name, id);
        if (!existing || existing.deleted) {
          throw new SdkError({
            code: 'VALIDATION_FAILED',
            message: `Record "${id}" not found in collection "${name}".`,
          });
        }
        if (
          options?.expectedRevision !== undefined &&
          options.expectedRevision !== existing.revision
        ) {
          throw new SdkError({
            code: 'REVISION_CONFLICT',
            message: `Expected revision ${options.expectedRevision}, found ${existing.revision}.`,
          });
        }
        return commitMutation({
          recordId: id,
          opType: 'remove',
          data: null,
          baseRevision: existing.revision,
          options,
        });
      },
      subscribe(listener) {
        return subscribe('operation', (evt) => {
          if (evt.collection === name) listener(evt);
        });
      },
    };
  }

  async function executeSyncCycle(
    mode: 'both' | 'push' | 'pull',
    signal?: AbortSignal,
  ): Promise<SyncExecutionSummary> {
    assertUsable();
    if (activeSyncPromise) return activeSyncPromise;

    const myGeneration = executionGeneration;
    activeSyncPromise = (async () => {
      const accessToken = (await config.auth?.getAccessToken()) ?? null;
      let pushedCount = 0;
      let acknowledgedCount = 0;
      let conflictedCount = 0;
      let rejectedCount = 0;
      let unknownCount = 0;
      let pulledCount = 0;

      if (mode === 'both' || mode === 'push') {
        const pending = (await config.storage.listPendingOperations()).filter(
          (op) => op.status === 'pending_sync' || op.status === 'outcome_unknown',
        );
        if (pending.length > 0 && !signal?.aborted) {
          pushedCount = pending.length;
          try {
            const outcomes = await config.transport.push(pending, { scope, accessToken, signal });
            if (myGeneration !== executionGeneration || lifecycle === 'disposed') {
              return {
                pushedCount,
                acknowledgedCount: 0,
                conflictedCount: 0,
                rejectedCount: 0,
                unknownCount: pending.length,
                pulledCount: 0,
                checkpoint: null,
              };
            }
            for (const outcome of outcomes) {
              await config.storage.updateOperationStatus(outcome.operationId, outcome.status, true);
              if (outcome.status === 'acknowledged') acknowledgedCount += 1;
              else if (outcome.status === 'conflicted') {
                conflictedCount += 1;
                if (outcome.conflict) {
                  await config.storage.recordConflict(outcome.conflict);
                  emit('conflict', outcome.conflict);
                }
              } else if (outcome.status === 'rejected') rejectedCount += 1;
              else unknownCount += 1;

              const op = pending.find((p) => p.operationId === outcome.operationId);
              if (op) {
                emit('operation', {
                  operationId: op.operationId,
                  collection: op.collection,
                  recordId: op.recordId,
                  status: outcome.status,
                });
              }
            }
          } catch (err) {
            // Transport interruption preserves pending ops as outcome_unknown (`SDK-027`).
            for (const op of pending) {
              await config.storage.updateOperationStatus(op.operationId, 'outcome_unknown', true);
              unknownCount += 1;
            }
            if (signal?.aborted) {
              throw new SdkError({
                code: 'OPERATION_CANCELLED',
                message:
                  'Sync interrupted by AbortSignal; pending operation outcomes remain recoverable.',
              });
            }
            throw new SdkError({
              code: 'NETWORK_UNAVAILABLE',
              message: err instanceof Error ? err.message : 'Push transport failed.',
            });
          }
        }
      }

      if ((mode === 'both' || mode === 'pull') && !signal?.aborted) {
        const cursor = await config.storage.getCheckpoint();
        const pulled = await config.transport.pull(cursor, { scope, accessToken, signal });
        if (myGeneration !== executionGeneration || lifecycle === 'disposed') {
          return {
            pushedCount,
            acknowledgedCount,
            conflictedCount,
            rejectedCount,
            unknownCount,
            pulledCount: 0,
            checkpoint: cursor,
          };
        }
        pulledCount = pulled.changes.length;
        await config.storage.setCheckpoint(pulled.nextCursor);
      }

      const checkpoint = await config.storage.getCheckpoint();
      await emitStatus();
      return {
        pushedCount,
        acknowledgedCount,
        conflictedCount,
        rejectedCount,
        unknownCount,
        pulledCount,
        checkpoint,
      };
    })().finally(() => {
      activeSyncPromise = null;
    });

    return activeSyncPromise;
  }

  async function getStatus(): Promise<SyncClientStatus> {
    if (lifecycle === 'disposed') {
      return {
        sdkVersion: SDK_VERSION,
        lifecycle,
        scope,
        storageAdapterId: config.storage.adapterId,
        durablePersistence: config.storage.capabilities.durablePersistence,
        pendingCount: 0,
        openConflictsCount: 0,
        checkpoint: null,
        activeSubscriptions: 0,
        plugins: pluginHost.snapshots(),
      };
    }
    const pending = await config.storage.listPendingOperations();
    const conflicts = await config.storage.listConflicts();
    const checkpoint = await config.storage.getCheckpoint();
    return {
      sdkVersion: SDK_VERSION,
      lifecycle,
      scope,
      storageAdapterId: config.storage.adapterId,
      durablePersistence: config.storage.capabilities.durablePersistence,
      pendingCount: pending.filter((op) => op.status !== 'acknowledged').length,
      openConflictsCount: conflicts.filter((c) => c.status === 'open').length,
      checkpoint,
      activeSubscriptions: countSubscriptions(),
      plugins: pluginHost.snapshots(),
    };
  }

  return {
    initialize,
    start,
    pause,
    resume,
    stop,
    dispose,
    getStatus,
    getDiagnostics: getStatus,
    async getPendingOperations() {
      assertUsable();
      return config.storage.listPendingOperations();
    },
    collection,
    sync: (opts) => executeSyncCycle('both', opts?.signal),
    push: (opts) => executeSyncCycle('push', opts?.signal),
    pull: (opts) => executeSyncCycle('pull', opts?.signal),
    subscribe,
    conflicts: {
      async list() {
        assertUsable();
        return config.storage.listConflicts();
      },
      async get(conflictId) {
        assertUsable();
        const all = await config.storage.listConflicts();
        return all.find((c) => c.conflictId === conflictId) ?? null;
      },
      async resolve(input) {
        assertUsable();
        const all = await config.storage.listConflicts();
        const target = all.find((c) => c.conflictId === input.conflictId);
        if (!target || target.status !== 'open') {
          throw new SdkError({
            code: 'VALIDATION_FAILED',
            message: `Open conflict "${input.conflictId}" not found.`,
          });
        }
        const def = collectionMap.get(target.collection);
        if (def) {
          const parsed = def.schema.safeParse({ ...input.resolvedData, id: target.recordId });
          if (!parsed.success) {
            throw new SdkError({
              code: 'VALIDATION_FAILED',
              message: `Resolved payload failed schema validation for "${target.collection}".`,
            });
          }
        }
        const resolvedRecord: StoredRecordEnvelope = {
          id: target.recordId,
          collection: target.collection,
          data: { ...input.resolvedData, id: target.recordId },
          revision: Math.max(target.localRevision, target.remoteRevision) + 1,
          deleted: false,
          updatedAt: new Date().toISOString(),
        };
        await config.storage.resolveConflictRecord(target.conflictId, resolvedRecord);
        return resolvedRecord;
      },
    },
    consistency: {
      async createManifest(collectionName) {
        assertUsable();
        const records = await config.storage.list(collectionName, {
          limit: maxQueryLimit,
          includeDeleted: true,
        });
        const sorted = [...records].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        const digests: string[] = [];
        for (const rec of sorted) {
          const fp = await computeRecordFingerprint('authoritative-replica-state', {
            workspaceId: scope.workspaceId,
            projectId: scope.projectId,
            collectionId: rec.collection,
            recordId: rec.id,
            recordIncarnation: '1',
            schemaVersion: 1,
            stateKind: rec.deleted ? 'tombstone' : 'active',
            revision: String(rec.revision),
            deletedAt: rec.deleted ? rec.updatedAt : null,
            payload: rec.deleted ? null : rec.data,
          });
          digests.push(fp.digest);
        }
        const digestHex = await sha256HexUtf8(digests.join('|'));
        return {
          collection: collectionName,
          recordCount: sorted.length,
          digestHex,
        };
      },
    },
  };
}
