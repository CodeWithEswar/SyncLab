import { RealtimeWakeupCoalescer } from '@synclab/core';
import {
  abortable,
  checkSignal,
  executeAdapterCycle,
  type EngineStorage,
  type Mode,
} from './cycle.js';
import { computeRecordFingerprint, sha256HexUtf8 } from '@synclab/algorithms';
import { canonicalizeJson } from '@synclab/protocol';
import { z } from 'zod';
import {
  clientScopeSchema,
  defineCollection,
  canTransitionSdkLifecycle,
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
import { SDK_VERSION, SdkError, toSdkError } from './errors.js';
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
  readonly metrics?: Readonly<{
    initializationMs: number;
    lastMutationMs: number;
    lastCycleMs: number;
    committed: number;
    storageErrors: number;
    lastCycle: SyncExecutionSummary | null;
  }>;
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
  getPendingOperations(options?: {
    readonly limit?: number;
    readonly offset?: number;
  }): Promise<readonly PendingOperationRecord[]>;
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
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }
  throw new SdkError({
    code: 'CONFIGURATION_INVALID',
    message: 'Web Crypto API is required to generate cryptographic UUID operation IDs.',
  });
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
  return buildClient(config);
}
type EngineConfig<T extends readonly CollectionDefinition[]> = Omit<
  SyncClientConfig<T>,
  'storage' | 'transport'
> & { storage: EngineStorage };
export function buildClient<const TCollections extends readonly CollectionDefinition[]>(
  config: SyncClientConfig<TCollections> | EngineConfig<TCollections>,
): SyncClient<TCollections> {
  if (
    !config ||
    config.storage?.capabilities?.atomicTransactions !== true ||
    typeof config.storage.adapterId !== 'string' ||
    !config.storage.adapterId ||
    (config.subscribeWakeups !== undefined && typeof config.subscribeWakeups !== 'function') ||
    (config.auth?.subscribe !== undefined && typeof config.auth.subscribe !== 'function') ||
    (config.auth?.refreshAccessToken !== undefined &&
      typeof config.auth.refreshAccessToken !== 'function') ||
    ('transport' in config &&
      !['setCheckpoint', 'recordConflict', 'updateOperationStatus', 'verifyIntegrity'].every(
        (k) => typeof Reflect.get(config.storage, k) === 'function',
      )) ||
    ![
      'initialize',
      'dispose',
      'get',
      'list',
      'applyAtomicMutation',
      'listPendingOperations',
      'getCheckpoint',
      'listConflicts',
      'resolveConflictRecord',
    ].every((k) => typeof Reflect.get(config.storage, k) === 'function') ||
    (!('transport' in config) && typeof config.storage.execute !== 'function') ||
    !Array.isArray(config.collections) ||
    !config.collections.length ||
    ('transport' in config &&
      (typeof config.transport?.push !== 'function' ||
        typeof config.transport?.pull !== 'function')) ||
    (config.auth && typeof config.auth.getAccessToken !== 'function') ||
    !z
      .object({
        batchSize: z.number().int().min(1).max(100).optional(),
        maxPages: z.number().int().min(1).max(20).optional(),
        timeoutMs: z.number().int().min(100).max(60000).optional(),
        maxQueryLimit: z.number().int().min(1).max(500).optional(),
      })
      .safeParse(config).success
  )
    throw toSdkError(null, 'CONFIGURATION_INVALID');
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

  const scope: StorageScope = Object.freeze(scopeParsed.data);
  const maxQueryLimit = Math.max(1, Math.min(500, Math.floor(config.maxQueryLimit ?? 100)));
  const collectionMap = new Map<string, CollectionDefinition>();
  for (const col of config.collections) {
    if (!col) throw toSdkError(null, 'CONFIGURATION_INVALID');
    if (collectionMap.has(col.name)) {
      throw new SdkError({
        code: 'CONFIGURATION_INVALID',
        message: `Duplicate collection definition "${col.name}".`,
      });
    }
    if (typeof col.schema?.safeParse !== 'function')
      throw toSdkError(null, 'CONFIGURATION_INVALID');
    collectionMap.set(col.name, defineCollection(col));
  }

  const pluginHost = new PluginHost();
  for (const plugin of config.plugins ?? []) {
    pluginHost.register(plugin);
  }

  const metrics = {
    initializationMs: 0,
    lastMutationMs: 0,
    lastCycleMs: 0,
    committed: 0,
    storageErrors: 0,
    lastCycle: null as SyncExecutionSummary | null,
  };
  let lifecycle: SdkLifecycleState = 'created';
  let controller: AbortController | null = null;
  let activeMode: Mode | null = null;
  let wakeUnsub: (() => void) | undefined;
  let coalescer: RealtimeWakeupCoalescer | undefined;
  const writes = new Set<Promise<unknown>>();
  function move(next: SdkLifecycleState) {
    if (lifecycle === next) return;
    if (!canTransitionSdkLifecycle(lifecycle, next))
      throw toSdkError(
        null,
        lifecycle === 'disposing' || lifecycle === 'disposed'
          ? 'CLIENT_DISPOSED'
          : 'CLIENT_NOT_INITIALIZED',
      );
    lifecycle = next;
  }
  function report(error: unknown) {
    const err = toSdkError(error);
    if (err.category === 'storage') metrics.storageErrors++;
    emit('error', {
      code: err.code,
      message: err.recommendedAction,
      correlationId: err.correlationId,
    });
    return err;
  }
  let initPromise: Promise<void> | null = null;
  let disposePromise: Promise<void> | null = null;
  let activeSyncPromise: Promise<SyncExecutionSummary> | null = null;
  let authUnsub: (() => void) | null = null;

  const listeners: { [K in SdkEventType]: Set<SdkEventListener<K>> } = {
    status: new Set(),
    operation: new Set(),
    change: new Set(),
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
      listeners.change.size +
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

  const pendingCount = async () =>
    config.storage.pendingCount
      ? config.storage.pendingCount()
      : (await config.storage.listPendingOperations()).filter((o) => o.status !== 'acknowledged')
          .length;
  async function emitStatus() {
    if (!listeners.status.size || disposePromise) return;
    const count = await pendingCount();
    const checkpoint = await config.storage.getCheckpoint();
    if (!disposePromise) emit('status', { lifecycle, pendingCount: count, checkpoint });
  }
  function disconnect() {
    const unsub = authUnsub;
    authUnsub = null;
    const wake = wakeUnsub;
    wakeUnsub = undefined;
    coalescer?.dispose();
    coalescer = undefined;
    for (const fn of [unsub, wake]) {
      try {
        fn?.();
      } catch (e) {
        report(e);
      }
    }
  }
  async function initialize(): Promise<void> {
    if (disposePromise) throw toSdkError(null, 'CLIENT_DISPOSED');
    if (initPromise) return initPromise;
    if (lifecycle !== 'created' && lifecycle !== 'failed') return;
    const started = performance.now();
    move('initializing');
    initPromise = Promise.resolve()
      .then(async () => {
        try {
          for (const cap of config.requiredCapabilities ?? []) {
            if (config.storage.capabilities[cap] !== true)
              throw toSdkError(null, 'STORAGE_CAPABILITY_MISSING');
          }
          if (config.auth?.subscribe) {
            authUnsub = config.auth.subscribe((next) => {
              if (next.accountId !== scope.accountId || !next.accessToken)
                void dispose().catch(report);
            });
          }
          if (disposePromise) throw toSdkError(null, 'CLIENT_DISPOSED');
          await config.storage.initialize(scope);
          if (disposePromise) throw toSdkError(null, 'CLIENT_DISPOSED');
          await pluginHost.activateAll({ scope, sdkVersion: SDK_VERSION, subscribe });
          if (config.subscribeWakeups) {
            coalescer = new RealtimeWakeupCoalescer(async () => {
              if (lifecycle !== 'running') return;
              if (activeSyncPromise) {
                await activeSyncPromise.catch(() => undefined);
                if (disposePromise) return;
              }
              if (lifecycle === 'running') await executeSyncCycle('pull').catch(() => undefined);
            });
            wakeUnsub = config.subscribeWakeups(() => {
              if (lifecycle === 'running') coalescer?.notify();
            });
          }
          metrics.initializationMs = performance.now() - started;
          move('ready');
          await emitStatus().catch(report);
        } catch (e) {
          disconnect();
          await pluginHost.disposeAll();
          if (!disposePromise) {
            move('failed');
            await config.storage.dispose().catch(report);
          }
          throw report(e);
        }
      })
      .finally(() => {
        initPromise = null;
      });
    return initPromise;
  }
  async function start() {
    assertUsable();
    if (lifecycle === 'running') return;
    move('starting');
    move('running');
    coalescer?.notify();
    await emitStatus().catch(report);
  }
  function pause() {
    assertUsable();
    if (lifecycle === 'paused') return;
    move('paused');
    controller?.abort();
    void emitStatus().catch(report);
  }
  const resume = start;
  function stop() {
    assertUsable();
    if (lifecycle === 'stopped') return;
    move('stopping');
    controller?.abort();
    move('stopped');
    void emitStatus().catch(report);
  }
  function dispose(): Promise<void> {
    if (disposePromise) return disposePromise;
    move('disposing');
    disposePromise = Promise.resolve().then(async () => {
      await Promise.allSettled([initPromise, activeSyncPromise, ...writes]);
      disconnect();
      await pluginHost.disposeAll();
      try {
        await config.storage.dispose();
      } catch (e) {
        throw report(e);
      } finally {
        move('disposed');
        emit('status', { lifecycle, pendingCount: 0, checkpoint: null });
        for (const set of Object.values(listeners)) set.clear();
      }
    });
    controller?.abort();
    return disposePromise;
  }
  function subscribe<T extends SdkEventType>(event: T, listener: SdkEventListener<T>): () => void {
    if (disposePromise) return () => undefined;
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
        message: 'Collection is not registered on this SyncClient.',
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

      const started = performance.now();
      const operationId = input.options?.operationId ?? makeUuidLike();
      if (
        !z
          .string()
          .min(1)
          .max(128)
          .regex(/^[^\0]+$/)
          .safeParse(input.recordId).success ||
        !z.string().min(1).max(128).safeParse(operationId).success
      )
        throw toSdkError(null, 'VALIDATION_FAILED');
      if (
        input.options?.expectedRevision !== undefined &&
        input.options.expectedRevision !== input.baseRevision
      )
        throw toSdkError(null, 'REVISION_CONFLICT');
      const nextRevision = input.baseRevision + 1;
      const now = new Date().toISOString();
      let fingerprint: string;
      try {
        const encoded = canonicalizeJson(input.data);
        if (new TextEncoder().encode(encoded).byteLength > 65536)
          throw toSdkError(null, 'RESOURCE_LIMIT_EXCEEDED');
        fingerprint = await sha256HexUtf8(
          canonicalizeJson({
            operationId,
            collection: name,
            recordId: input.recordId,
            opType: input.opType,
            baseRevision: input.baseRevision,
            payload: input.data,
          }),
        );
      } catch (e) {
        throw toSdkError(e, 'VALIDATION_FAILED');
      }
      assertUsable();
      if (input.options?.signal) checkSignal(input.options.signal);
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

      const write = config.storage.applyAtomicMutation({ record, operation });
      writes.add(write);
      const { duplicate } = await write
        .catch((e) => {
          throw report(e);
        })
        .finally(() => writes.delete(write));
      metrics.lastMutationMs = performance.now() - started;
      if (!duplicate) metrics.committed++;
      emit('operation', {
        operationId,
        collection: name,
        recordId: input.recordId,
        status: 'pending_sync',
      });
      await emitStatus().catch(report);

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
        if (
          !Number.isSafeInteger(requested) ||
          requested < 1 ||
          !Number.isSafeInteger(options?.offset ?? 0) ||
          (options?.offset ?? 0) < 0 ||
          requested > maxQueryLimit
        ) {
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
            message: 'Record not found in this collection.',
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
            message: 'Record not found in this collection.',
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

  async function executeSyncCycle(mode: Mode, signal?: AbortSignal): Promise<SyncExecutionSummary> {
    assertUsable();
    if (lifecycle === 'paused' || lifecycle === 'stopped')
      throw toSdkError(null, 'CLIENT_NOT_INITIALIZED');
    if (signal) checkSignal(signal);
    if (activeSyncPromise) {
      if (activeMode !== mode || signal) throw toSdkError(null, 'RESOURCE_LIMIT_EXCEEDED');
      return activeSyncPromise;
    }
    const started = performance.now();
    activeMode = mode;
    const abort = new AbortController();
    controller = abort;
    const cancel = () => abort.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(
      () => abort.abort(new DOMException('Timeout', 'TimeoutError')),
      config.timeoutMs ?? 30000,
    );
    activeSyncPromise = Promise.resolve()
      .then(async () => {
        const args = {
          mode,
          signal: abort.signal,
          emit,
          batchSize: config.batchSize ?? 50,
          maxPages: config.maxPages ?? 5,
        };
        checkSignal(abort.signal);
        if (!('transport' in config)) return config.storage.execute(args);
        const accessToken = config.auth
          ? ((await abortable(
              abort.signal,
              config.auth.getAccessToken().catch(() => null),
            )) ??
            (await abortable(
              abort.signal,
              config.auth.refreshAccessToken?.().catch(() => null) ?? Promise.resolve(null),
            )) ??
            null)
          : null;
        if (config.auth && !accessToken) throw toSdkError(null, 'AUTHENTICATION_REQUIRED');
        checkSignal(abort.signal);
        return executeAdapterCycle({
          ...args,
          transport: config.transport,
          storage: config.storage,
          scope,
          accessToken,
          collections: collectionMap,
        });
      })
      .catch((e) => {
        throw report(e);
      })
      .then((result) => {
        metrics.lastCycle = { ...result };
        return result;
      })
      .finally(async () => {
        metrics.lastCycleMs = performance.now() - started;
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        controller = null;
        activeMode = null;
        activeSyncPromise = null;
        await emitStatus().catch(report);
      });
    return activeSyncPromise;
  }
  async function getStatus(): Promise<SyncClientStatus> {
    if (
      disposePromise ||
      lifecycle === 'created' ||
      lifecycle === 'initializing' ||
      lifecycle === 'failed'
    ) {
      return {
        sdkVersion: SDK_VERSION,
        lifecycle,
        scope,
        storageAdapterId: config.storage.adapterId,
        durablePersistence: config.storage.capabilities.durablePersistence,
        pendingCount: 0,
        openConflictsCount: 0,
        checkpoint: null,
        activeSubscriptions: disposePromise ? 0 : countSubscriptions(),
        plugins: pluginHost.snapshots(),
      };
    }
    const pending = await pendingCount();
    const conflicts = await config.storage.listConflicts();
    const checkpoint = await config.storage.getCheckpoint();
    return {
      sdkVersion: SDK_VERSION,
      lifecycle,
      scope,
      storageAdapterId: config.storage.adapterId,
      durablePersistence: config.storage.capabilities.durablePersistence,
      pendingCount: pending,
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
    async getDiagnostics() {
      return { ...(await getStatus()), metrics: structuredClone(metrics) };
    },
    async getPendingOperations(options = {}) {
      assertUsable();
      const page = z
        .strictObject({
          limit: z.number().int().min(1).max(500).default(500),
          offset: z.number().int().nonnegative().safe().default(0),
        })
        .safeParse(options);
      if (!page.success) throw toSdkError(null, 'VALIDATION_FAILED');
      return (await config.storage.listPendingOperations(page.data)).slice(0, page.data.limit);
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
            message: 'Open conflict not found.',
          });
        }
        const def = collectionMap.get(target.collection);
        if (!def) throw toSdkError(null, 'SCHEMA_INCOMPATIBLE');
        const parsed = def.schema.safeParse({ ...input.resolvedData, id: target.recordId });
        if (!parsed.success) {
          throw new SdkError({
            code: 'VALIDATION_FAILED',
            message: `Resolved payload failed schema validation for "${target.collection}".`,
          });
        }
        const resolvedRecord: StoredRecordEnvelope = {
          id: target.recordId,
          collection: target.collection,
          data: parsed.data,
          revision: Math.max(target.localRevision, target.remoteRevision) + 1,
          deleted: false,
          updatedAt: new Date().toISOString(),
        };
        assertUsable();
        const resolving = config.storage.resolveConflictRecord(target.conflictId, resolvedRecord);
        writes.add(resolving);
        await resolving.finally(() => writes.delete(resolving));
        emit('change', { collection: target.collection, recordId: target.recordId });
        await emitStatus().catch(report);
        return (await config.storage.get(target.collection, target.recordId)) ?? resolvedRecord;
      },
    },
    consistency: {
      async createManifest(collectionName) {
        assertUsable();
        const records: StoredRecordEnvelope[] = [];
        for (;;) {
          const page = await config.storage.list(collectionName, {
            limit: maxQueryLimit,
            offset: records.length,
            includeDeleted: true,
          });
          records.push(...page);
          if (records.length > 10000) throw toSdkError(null, 'RESOURCE_LIMIT_EXCEEDED');
          if (page.length < maxQueryLimit) break;
        }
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
