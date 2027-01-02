import {
  HttpSyncTransport,
  LocalMutationEngine,
  PersistentQueueEngine,
  PushSyncEngine,
  PullSyncEngine,
  SnapshotBootstrapEngine,
  type MutationPolicyContext,
  type MutationContext,
  type QueueOperationRecord,
  type LocalMutationStore,
} from '@synclab/core';
import { operationEnvelopeV1Schema, parseScopedCursor } from '@synclab/protocol';
import type { ReplicaStores } from '@synclab/sqlite-adapter';
import { z } from 'zod';
import { createDispatcher } from './dispatch.js';
import { buildClient } from './client.js';
import type {
  CollectionDefinition,
  SyncClientConfig,
  StoredRecordEnvelope,
  PendingOperationRecord,
  SdkAuthProvider,
} from './contracts.js';
import { abortable, checkSignal, type EngineStorage } from './cycle.js';
import { toSdkError } from './errors.js';

export type ReplicaConfig<T extends readonly CollectionDefinition[]> = Omit<
  SyncClientConfig<T>,
  'storage' | 'transport' | 'accountId' | 'auth'
> & {
  accountId: string;
  collectionIds: Readonly<Record<T[number]['name'], string>>;
  policy: () => MutationPolicyContext;
  connection?: {
    baseUrl: string;
    auth: SdkAuthProvider;
    fetchImpl?: typeof fetch;
    maxRetries?: number;
  };
};
export interface ReplicaSession {
  stores: ReplicaStores;
  close: () => void;
}
export type ReplicaOpener = (scope: MutationContext) => Promise<ReplicaSession>;
const stream = 'default';
const uuid = z.string().uuid();
const invalid = () => toSdkError(null, 'CONFIGURATION_INVALID');
function status(op: QueueOperationRecord): PendingOperationRecord['status'] {
  switch (op.status) {
    case 'conflict':
      return 'conflicted';
    case 'rejected':
    case 'dead_letter':
      return 'rejected';
    case 'acknowledged':
    case 'outcome_unknown':
      return op.status;
    default:
      return 'pending_sync';
  }
}
export function createSqliteClient<const T extends readonly CollectionDefinition[]>(
  options: ReplicaConfig<T>,
  open: ReplicaOpener,
) {
  if (
    !options ||
    !Array.isArray(options.collections) ||
    !options.collectionIds ||
    typeof open !== 'function'
  )
    throw invalid();
  const { connection, accountId, workspaceId, projectId, replicaId: deviceId } = options;
  const context = { accountId, workspaceId, projectId, deviceId, isGuest: !connection };
  if (
    ![accountId, workspaceId, projectId, deviceId].every((v) => uuid.safeParse(v).success) ||
    typeof options.policy !== 'function'
  )
    throw invalid();
  const ids: Readonly<Record<string, string>> = Object.freeze({ ...options.collectionIds });
  const defs = new Map<string, CollectionDefinition>();
  for (const def of options.collections) {
    if (!def || def.conflictPolicy !== 'manual') throw invalid();
    const id = ids[def.name];
    if (!id || !uuid.safeParse(id).success || defs.has(id)) throw invalid();
    defs.set(id, def);
  }
  if (
    connection &&
    (!z.number().int().min(0).max(3).optional().safeParse(connection.maxRetries).success ||
      (connection.fetchImpl !== undefined && typeof connection.fetchImpl !== 'function') ||
      typeof (connection.fetchImpl ?? globalThis.fetch) !== 'function')
  )
    throw invalid();
  const dispatch = createDispatcher(
    connection?.fetchImpl ?? globalThis.fetch,
    connection?.maxRetries ?? 1,
  );
  if (connection) {
    if (!z.url().safeParse(connection.baseUrl).success || !connection.auth?.getAccessToken)
      throw invalid();
    const url = new URL(connection.baseUrl);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !(
        url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))
      )
    )
      throw invalid();
  }
  function definition(id: string) {
    const d = defs.get(id);
    if (!d) throw toSdkError(null, 'SCHEMA_INCOMPATIBLE');
    return d;
  }
  function collectionId(name: string) {
    const id = ids[name];
    if (!id || !defs.has(id)) throw invalid();
    return id;
  }
  let session: ReplicaSession | undefined;
  function db() {
    if (!session) throw toSdkError(null, 'CLIENT_NOT_INITIALIZED');
    return session.stores;
  }
  const checkpoint = () => db().pull.getCheckpoint(stream)?.cursorSequence ?? null;
  function envelope(
    r: NonNullable<ReturnType<LocalMutationStore['getRecord']>>,
  ): StoredRecordEnvelope {
    const d = definition(r.collectionId);
    const checked = d.schema.safeParse({ ...r.payload, id: r.id });
    if (r.schemaVersion !== d.schemaVersion || (!r.deletedAt && !checked.success))
      throw toSdkError(null, 'SCHEMA_INCOMPATIBLE');
    return {
      id: r.id,
      collection: d.name,
      data: r.deletedAt ? {} : (checked.data ?? {}),
      deleted: !!r.deletedAt,
      revision: r.localRevision,
      updatedAt: r.updatedAt,
    };
  }
  const storage: EngineStorage = {
    adapterId: 'synclab-sqlite',
    capabilities: {
      atomicTransactions: true,
      durablePersistence: true,
      workerIsolation: false,
      crossCollectionTransactions: false,
      integrityVerification: true,
      multiInstanceOwnership: false,
      indexedQueries: true,
      storageSizeObservation: false,
    },
    async initialize() {
      session = await open(context);
      const actual = db().mutation.getScopeContext();
      if (
        actual.workspaceId !== workspaceId ||
        actual.projectId !== projectId ||
        actual.deviceId !== deviceId ||
        actual.accountId !== accountId ||
        actual.isGuest !== context.isGuest
      )
        throw invalid();
      for (const [id, d] of defs) db().register(id, d.name, d.schemaVersion);
      new PersistentQueueEngine(db().queue).recoverStaleClaims();
    },
    async dispose() {
      session?.close();
      session = undefined;
    },
    async get(name, id) {
      const r = db().mutation.getRecord(id);
      return r && r.collectionId === collectionId(name) ? envelope(r) : null;
    },
    async list(name, opts) {
      const limit = opts?.limit ?? 100;
      const offset = opts?.offset ?? 0;
      const result: StoredRecordEnvelope[] = [];
      let skip = opts?.filter ? offset : 0;
      for (let pos = opts?.filter ? 0 : offset; ; pos += limit) {
        const rows = db().mutation.listRecords(collectionId(name), {
          limit,
          offset: pos,
          includeDeleted: !!opts?.includeDeleted,
        });
        for (const row of rows) {
          const record = envelope(row);
          if (opts?.filter && !Object.entries(opts.filter).every(([k, v]) => record.data[k] === v))
            continue;
          if (skip > 0) {
            skip--;
            continue;
          }
          result.push(record);
          if (result.length === limit) return result;
        }
        if (rows.length < limit) return result;
      }
    },
    async applyAtomicMutation({ operation: op }) {
      const store = db();
      const id = collectionId(op.collection);
      const base = {
        collectionId: id,
        operationId: op.operationId,
        recordId: op.recordId,
        schemaVersion: definition(id).schemaVersion,
      };
      const policy = options.policy();
      if (!uuid.safeParse(op.operationId).success || !uuid.safeParse(op.recordId).success)
        throw toSdkError(null, 'VALIDATION_FAILED');
      if (context.isGuest !== (policy.authState === 'guest-local')) throw invalid();
      const result = await new LocalMutationEngine(store.mutation).execute(
        context,
        op.opType === 'create'
          ? { ...base, type: 'create', payload: op.payload ?? {} }
          : op.opType === 'update'
            ? {
                ...base,
                type: 'update',
                payload: op.payload ?? {},
                expectedLocalRevision: op.baseRevision,
              }
            : { ...base, type: 'delete', expectedLocalRevision: op.baseRevision },
        {
          policy,
          checkQueueCapacity: (bytes) =>
            store.canAccept(bytes)
              ? null
              : { code: 'QUEUE_CAPACITY_EXCEEDED', message: 'Outbox capacity reached.' },
        },
      );
      if (result.status !== 'committed') {
        const code = result.error.code;
        throw toSdkError(
          null,
          result.status === 'unknown-outcome'
            ? 'OUTCOME_UNKNOWN'
            : code === 'QUEUE_CAPACITY_EXCEEDED'
              ? 'RESOURCE_LIMIT_EXCEEDED'
              : code === 'MUTATION_NOT_AUTHORIZED' || code === 'OFFLINE_AUTHORIZATION_EXPIRED'
                ? 'AUTHORIZATION_DENIED'
                : code === 'RECORD_ALREADY_EXISTS' ||
                    code === 'LOCAL_REVISION_MISMATCH' ||
                    code === 'OPERATION_ID_REUSED'
                  ? 'REVISION_CONFLICT'
                  : code === 'MUTATION_TRANSACTION_FAILED'
                    ? 'STORAGE_UNAVAILABLE'
                    : 'VALIDATION_FAILED',
        );
      }
      return { duplicate: result.deduplicated };
    },
    async listPendingOperations(options) {
      return db()
        .queue.listPage(options?.limit ?? 500, options?.offset ?? 0)
        .map((op): PendingOperationRecord => {
          const message = operationEnvelopeV1Schema.parse(JSON.parse(op.canonicalEnvelope));
          return {
            operationId: op.operationId,
            idempotencyKey: op.operationId,
            collection: definition(op.collectionId).name,
            recordId: op.recordId,
            opType: op.operationType === 'delete' ? 'remove' : op.operationType,
            baseRevision: op.resultLocalRevision - 1,
            nextRevision: op.resultLocalRevision,
            payload: message.operation.type === 'delete' ? null : message.operation.payload,
            fingerprint: op.fingerprint,
            status: status(op),
            createdAt: op.createdAt,
            attempts: op.dispatchAttemptCount,
          };
        });
    },
    async pendingCount() {
      return db().pendingCount();
    },
    async getCheckpoint() {
      return checkpoint();
    },
    async listConflicts() {
      return db()
        .pull.listLocalConflicts()
        .map((c) => ({
          conflictId: c.id,
          collection: definition(c.collectionId).name,
          recordId: c.recordId,
          localRevision: c.localRevision,
          remoteRevision: Number(c.serverRevision),
          localPayload: c.localPayload,
          remotePayload: c.serverPayload,
          status: c.status,
          detectedAt: c.detectedAt,
        }));
    },
    async resolveConflictRecord(conflictId, resolved) {
      const store = db();
      const conflict = store.pull
        .listLocalConflicts()
        .find((c) => c.id === conflictId && c.status === 'open');
      if (!conflict || conflict.conflictType !== 'concurrent_update')
        throw toSdkError(null, 'REVISION_CONFLICT');
      const policy = options.policy();
      if (context.isGuest !== (policy.authState === 'guest-local')) throw invalid();
      const result = await new LocalMutationEngine(store.mutation).execute(
        context,
        {
          type: 'update',
          operationId: crypto.randomUUID(),
          collectionId: conflict.collectionId,
          recordId: conflict.recordId,
          expectedLocalRevision: conflict.localRevision,
          payload: resolved.data,
          schemaVersion: definition(conflict.collectionId).schemaVersion,
        },
        {
          policy,
          resolution: { conflictId, serverRevision: Number(conflict.serverRevision) },
          checkQueueCapacity: (bytes) =>
            store.canAccept(bytes)
              ? null
              : { code: 'QUEUE_CAPACITY_EXCEEDED', message: 'Outbox capacity reached.' },
        },
      );
      if (result.status !== 'committed')
        throw toSdkError(
          null,
          result.status === 'unknown-outcome'
            ? 'OUTCOME_UNKNOWN'
            : result.error.code === 'MUTATION_TRANSACTION_FAILED'
              ? 'STORAGE_UNAVAILABLE'
              : result.error.code === 'MUTATION_NOT_AUTHORIZED'
                ? 'AUTHORIZATION_DENIED'
                : 'REVISION_CONFLICT',
        );
    },
    async execute({ mode, signal, batchSize, maxPages, emit }) {
      if (!connection) throw toSdkError(null, 'STORAGE_CAPABILITY_MISSING');
      const store = db();
      const { auth } = connection;
      const token =
        (await abortable(
          signal,
          auth.getAccessToken().catch(() => null),
        )) ??
        (await abortable(
          signal,
          auth.refreshAccessToken?.().catch(() => null) ?? Promise.resolve(null),
        ));
      if (!token) throw toSdkError(null, 'AUTHENTICATION_REQUIRED');
      checkSignal(signal);
      let currentToken = token;
      let refreshed = false;
      let httpStatus: number | null = null;

      const transport = new HttpSyncTransport({
        baseUrl: connection.baseUrl,
        // The outer cycle still caps the total duration, including refresh and retries.
        defaultTimeoutMs: options.timeoutMs ?? 30000,
        getAccessToken: async () => currentToken,
        fetchImpl: async (url, init) => {
          checkSignal(signal);
          const safe = { ...init, redirect: 'error' as const };
          let response = await dispatch(url, safe, signal);
          if (response.status === 401 && !refreshed && auth.refreshAccessToken) {
            refreshed = true;
            const next = await abortable(
              signal,
              auth.refreshAccessToken().catch(() => null),
            );
            if (next) {
              checkSignal(signal);
              await response.body?.cancel();
              currentToken = next;
              const headers = new Headers(init?.headers);
              headers.set('authorization', 'Bearer ' + next);
              response = await dispatch(url, { ...safe, headers }, signal);
            }
          }
          httpStatus = response.status;
          checkSignal(signal);
          return response;
        },
      });
      function checkAuth() {
        checkSignal(signal);
        if (httpStatus === 401) throw toSdkError(null, 'AUTHENTICATION_REQUIRED');
        if (httpStatus === 403 || httpStatus === 404)
          throw toSdkError(null, 'AUTHORIZATION_DENIED');
      }
      let pushedCount = 0,
        acknowledgedCount = 0,
        unknownCount = 0,
        conflictedCount = 0,
        rejectedCount = 0,
        pulledCount = 0;
      if (mode !== 'pull') {
        const queue = new PersistentQueueEngine(store.queue);
        queue.recoverStaleClaims();
        const before = store.queue.listActiveOperations();
        for (const op of before.filter((o) => o.status === 'outcome_unknown').slice(0, batchSize)) {
          const transition = queue.transitionOperation({
            operationId: op.operationId,
            toStatus: 'pending',
            actor: 'recovery',
          });
          if (!transition.ok) throw toSdkError(null, 'OUTCOME_UNKNOWN');
        }
        const push = new PushSyncEngine({
          queueEngine: queue,
          reconciliationStore: store.reconciliation,
          transport,
        });
        const p = await push.executePush({
          ownerId: crypto.randomUUID(),
          signal,
          maxBatches: 1,
          leaseTtlMs: Math.max(30000, options.timeoutMs ?? 30000),
          maxOperationsPerBatch: batchSize,
        });
        checkAuth();
        pushedCount = p.operationsAttempted;
        acknowledgedCount = p.appliedCount + p.duplicateCount;
        unknownCount = p.unknownCount;
        conflictedCount = p.conflictCount;
        rejectedCount = p.rejectedCount;
        for (const old of before) {
          const op = store.queue.getOperation(old.operationId);
          if (op && op.status !== old.status)
            emit('operation', {
              operationId: op.operationId,
              collection: definition(op.collectionId).name,
              recordId: op.recordId,
              status: status(op),
            });
        }
        if (p.errorCategory && !unknownCount && !rejectedCount && !conflictedCount)
          throw toSdkError(null, 'NETWORK_UNAVAILABLE');
      }
      if (mode !== 'push') {
        const changed = new Map<string, string>();
        let recoveryRequested = false;
        const pullContext = {
          ...context,
          protocolVersion: 1 as const,
          streamId: stream,
          executionGeneration: crypto.randomUUID(),
        };
        const pull = new PullSyncEngine({
          store: store.pull,
          isGenerationActive: () => !signal.aborted,
          transport: {
            async pull(req, opts) {
              const result = await transport.pull(req, opts);
              checkAuth();
              const recovery = result.resyncRequired;
              if (recovery) {
                if (recovery.requestId !== req.requestId || recovery.streamId !== req.streamId)
                  throw toSdkError(null, 'PROTOCOL_INCOMPATIBLE');
                recoveryRequested =
                  recovery.reason === 'CURSOR_EXPIRED' || recovery.reason === 'CHECKPOINT_INVALID';
              }
              const page = result.response;
              if (page) {
                const cursor = page.nextCursor ? parseScopedCursor(page.nextCursor) : null;
                let seq = BigInt(checkpoint() ?? '0');
                if (page.requestId !== req.requestId || page.changes.length > req.limit)
                  throw toSdkError(null, 'PROTOCOL_INCOMPATIBLE');
                for (const row of page.changes) {
                  const def = definition(row.collectionId);
                  if (
                    row.schemaVersion !== def.schemaVersion ||
                    (row.changeType !== 'delete' &&
                      (!def.schema.safeParse({ ...row.payload, id: row.recordId }).success ||
                        (row.payload?.['id'] !== undefined && row.payload['id'] !== row.recordId)))
                  )
                    throw toSdkError(null, 'SCHEMA_INCOMPATIBLE');
                  if (BigInt(row.sequence) <= seq) throw toSdkError(null, 'PROTOCOL_INCOMPATIBLE');
                  seq = BigInt(row.sequence);
                  changed.set(row.recordId, def.name);
                }
                if (
                  (page.hasMore && !page.changes.length) ||
                  (page.changes.length && (!cursor || BigInt(cursor.sequence) !== seq))
                )
                  throw toSdkError(null, 'PROTOCOL_INCOMPATIBLE');
              }
              return result;
            },
          },
        });
        const res = await pull.executePull(pullContext, { signal, maxPages, pageSize: batchSize });
        checkAuth();
        pulledCount = res.appliedCount;
        let conflicts = res.conflictsRecorded;
        if (recoveryRequested && res.recoveryReason) {
          const bootstrap = new SnapshotBootstrapEngine(store.pull, {
            pull: transport.pull.bind(transport),
            async bootstrap(req, opts) {
              const result = await transport.bootstrap(req, opts);
              checkAuth();
              if (
                !result.ok &&
                (result.httpStatus === null ||
                  result.httpStatus === 409 ||
                  result.httpStatus >= 500)
              )
                throw toSdkError(null, 'NETWORK_UNAVAILABLE');
              for (const row of result.response?.records ?? []) {
                const def = definition(row.collectionId);
                if (
                  row.schemaVersion !== def.schemaVersion ||
                  (!row.deletedAt &&
                    (!def.schema.safeParse({ ...row.payload, id: row.recordId }).success ||
                      (row.payload['id'] !== undefined && row.payload['id'] !== row.recordId)))
                )
                  throw toSdkError(null, 'SCHEMA_INCOMPATIBLE');
                changed.set(row.recordId, def.name);
              }
              return result;
            },
          });
          const restored = await bootstrap.executeBootstrap(pullContext, {
            signal,
            maxPages: 50,
            pageSize: 200,
          });
          checkAuth();
          if (restored.errorMessage) throw toSdkError(null, 'PROTOCOL_INCOMPATIBLE');
          pulledCount += restored.recordsActivated;
          conflicts += restored.conflictsRecorded;
        } else if (res.errorMessage)
          throw toSdkError(
            null,
            res.recoveryReason ? 'PROTOCOL_INCOMPATIBLE' : 'NETWORK_UNAVAILABLE',
          );
        conflictedCount += conflicts;
        for (const [recordId, collection] of changed) emit('change', { collection, recordId });
        if (conflicts)
          for (const conflict of await storage.listConflicts())
            if (conflict.status === 'open' && changed.has(conflict.recordId))
              emit('conflict', conflict);
      }
      return {
        pushedCount,
        acknowledgedCount,
        unknownCount,
        conflictedCount,
        rejectedCount,
        pulledCount,
        checkpoint: checkpoint(),
      };
    },
  };
  return buildClient({ ...options, storage, ...(connection ? { auth: connection.auth } : {}) });
}
