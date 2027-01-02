import { SDK_VERSION, toSdkError } from '../errors.js';
import type {
  AdapterCapabilities,
  CollectionQueryOptions,
  MutationOutcomeStatus,
  PendingOperationRecord,
  SdkConflictRecord,
  SdkStorageAdapter,
  SdkTransportAdapter,
  StorageScope,
  StoredRecordEnvelope,
  TransportPushOutcome,
} from '../contracts.js';

export const NON_DURABLE_CAPABILITIES: AdapterCapabilities = {
  durablePersistence: false,
  atomicTransactions: true,
  crossCollectionTransactions: true,
  workerIsolation: false,
  multiInstanceOwnership: false,
  indexedQueries: false,
  integrityVerification: true,
  storageSizeObservation: false,
};

/**
 * Explicitly NON-DURABLE in-memory storage adapter for unit tests, conformance tests,
 * and educational SDK demonstrations (`SDK-018`). NEVER use as a production fallback.
 */
export function createInMemoryStorageAdapter(): SdkStorageAdapter {
  const records = new Map<string, StoredRecordEnvelope>();
  const outbox = new Map<string, PendingOperationRecord>();
  const conflicts = new Map<string, SdkConflictRecord>();
  let checkpoint: string | null = null;
  let scope: StorageScope | null = null;
  let disposed = false;

  const keyFor = (collection: string, id: string): string => `${collection}\0${id}`;

  return {
    adapterId: 'synclab-in-memory-non-durable',
    adapterVersion: SDK_VERSION,
    capabilities: NON_DURABLE_CAPABILITIES,
    async initialize(nextScope) {
      if (
        scope &&
        (scope.accountId !== nextScope.accountId ||
          scope.projectId !== nextScope.projectId ||
          scope.workspaceId !== nextScope.workspaceId ||
          scope.replicaId !== nextScope.replicaId)
      ) {
        throw new Error('In-memory storage scope mismatch.');
      }
      scope = nextScope;
      disposed = false;
    },
    async get(collection, id) {
      const rec = records.get(keyFor(collection, id));
      return rec ? structuredClone(rec) : null;
    },
    async list(collection, options?: CollectionQueryOptions) {
      const limit = options?.limit ?? 100;
      const offset = Math.max(0, options?.offset ?? 0);
      const out: StoredRecordEnvelope[] = [];
      for (const rec of records.values()) {
        if (rec.collection !== collection) continue;
        if (!options?.includeDeleted && rec.deleted) continue;
        if (options?.filter) {
          let match = true;
          for (const [k, v] of Object.entries(options.filter)) {
            if (rec.data[k] !== v) {
              match = false;
              break;
            }
          }
          if (!match) continue;
        }
        out.push(rec);
        if (out.length >= offset + limit) break;
      }
      return structuredClone(out.slice(offset, offset + limit));
    },
    async applyAtomicMutation({ record, operation }) {
      const existingOp = outbox.get(operation.operationId);
      if (existingOp) {
        if (existingOp.fingerprint !== operation.fingerprint)
          throw toSdkError(null, 'REVISION_CONFLICT');
        return { duplicate: true };
      }
      if (outbox.size >= 10000) throw toSdkError(null, 'RESOURCE_LIMIT_EXCEEDED');
      const key = keyFor(record.collection, record.id);
      const current = records.get(key);
      if ((current?.revision ?? 0) !== operation.baseRevision && !(record.deleted && !current))
        throw toSdkError(null, 'REVISION_CONFLICT');
      const copy = structuredClone({ record, operation });
      records.set(key, copy.record);
      outbox.set(operation.operationId, copy.operation);
      return { duplicate: false };
    },
    async pendingCount() {
      const openKeys = new Set<string>();
      for (const c of conflicts.values()) {
        if (c.status === 'open') openKeys.add(keyFor(c.collection, c.recordId));
      }
      let count = 0;
      for (const o of outbox.values()) {
        if (
          o.status === 'pending_sync' ||
          o.status === 'outcome_unknown' ||
          o.status === 'locally_committed' ||
          (o.status === 'conflicted' && openKeys.has(keyFor(o.collection, o.recordId)))
        ) {
          count++;
        }
      }
      return count;
    },
    async applyPage(changes, cursor, previous) {
      if (checkpoint !== previous) throw toSdkError(null, 'REVISION_CONFLICT');
      const openKeys = new Set<string>();
      for (const c of conflicts.values()) {
        if (c.status === 'open') openKeys.add(keyFor(c.collection, c.recordId));
      }
      const staged = new Map<string, StoredRecordEnvelope>();
      for (const rec of structuredClone(changes)) {
        const key = keyFor(rec.collection, rec.id);
        const old = staged.get(key) ?? records.get(key);
        if (old && old.revision > rec.revision) continue;
        if (
          old &&
          old.revision === rec.revision &&
          old.deleted === rec.deleted &&
          JSON.stringify(old.data) === JSON.stringify(rec.data)
        )
          continue;
        if (
          old &&
          (old.revision === rec.revision ||
            old.deleted ||
            [...outbox.values()].some(
              (o) =>
                o.recordId === rec.id &&
                o.collection === rec.collection &&
                (o.status === 'pending_sync' ||
                  o.status === 'outcome_unknown' ||
                  o.status === 'locally_committed' ||
                  (o.status === 'conflicted' && openKeys.has(key))),
            ))
        )
          throw toSdkError(null, 'REVISION_CONFLICT');
        staged.set(key, rec);
      }
      for (const [key, rec] of staged) records.set(key, rec);
      checkpoint = cursor;
    },
    async listEligibleOperations(limit) {
      const result: PendingOperationRecord[] = [];
      for (const op of outbox.values()) {
        if (op.status === 'pending_sync' || op.status === 'outcome_unknown') result.push(op);
        if (result.length >= limit) break;
      }
      return structuredClone(result);
    },
    async listPendingOperations(options) {
      const values = [...outbox.values()];
      return structuredClone(
        options ? values.slice(options.offset, options.offset + options.limit) : values,
      );
    },
    async updateOperationStatus(
      operationId: string,
      status: MutationOutcomeStatus,
      incrementAttempt = false,
    ) {
      const current = outbox.get(operationId);
      if (!current) return;
      outbox.set(operationId, {
        ...current,
        status,
        attempts: incrementAttempt ? current.attempts + 1 : current.attempts,
      });
    },
    async getCheckpoint() {
      return checkpoint;
    },
    async setCheckpoint(cursor) {
      checkpoint = cursor;
    },
    async listConflicts() {
      return structuredClone([...conflicts.values()]);
    },
    async recordConflict(conflict) {
      conflicts.set(conflict.conflictId, structuredClone(conflict));
    },
    async resolveConflictRecord(conflictId, resolvedRecord) {
      const existing = conflicts.get(conflictId);
      if (!existing || existing.status !== 'open') {
        throw toSdkError(null, 'REVISION_CONFLICT');
      }
      const key = keyFor(resolvedRecord.collection, resolvedRecord.id);
      const opId = `res_${conflictId}_${resolvedRecord.revision}`;
      const clonedRecord: StoredRecordEnvelope = structuredClone(resolvedRecord);
      conflicts.set(conflictId, { ...existing, status: 'resolved' });
      records.set(key, clonedRecord);
      if (!outbox.has(opId)) {
        outbox.set(opId, {
          operationId: opId,
          idempotencyKey: opId,
          collection: clonedRecord.collection,
          recordId: clonedRecord.id,
          opType: 'update',
          baseRevision: Math.max(existing.localRevision, existing.remoteRevision),
          nextRevision: clonedRecord.revision,
          payload: structuredClone(clonedRecord.data),
          fingerprint: `resolve:${conflictId}:${resolvedRecord.revision}`,
          status: 'pending_sync',
          createdAt: clonedRecord.updatedAt,
          attempts: 0,
        });
      }
    },
    async verifyIntegrity() {
      return {
        ok: !disposed,
        detail: disposed
          ? 'Adapter already disposed.'
          : `Verified ${records.size} records and ${outbox.size} outbox entries in memory.`,
      };
    },
    async dispose() {
      disposed = true;
    },
  };
}

export interface MockTransportOptions {
  readonly failPush?: boolean;
  readonly injectConflictForRecordId?: string;
}

/**
 * Deterministic mock transport strictly for SDK tests and conformance verification.
 */
export function createMockTransportAdapter(
  options: MockTransportOptions = {},
): SdkTransportAdapter {
  const seenEffects = new Set<string>();
  let cursorSeq = 0;

  return {
    adapterId: 'synclab-mock-transport',
    protocolVersion: 'sync/v1',
    async push(operations): Promise<readonly TransportPushOutcome[]> {
      if (options.failPush) throw new Error('Simulated network blackout.');
      return operations.map((op) => {
        if (
          options.injectConflictForRecordId &&
          op.recordId === options.injectConflictForRecordId
        ) {
          return {
            operationId: op.operationId,
            status: 'conflicted',
            conflict: {
              conflictId: `cf_${op.operationId}`,
              collection: op.collection,
              recordId: op.recordId,
              localRevision: op.nextRevision,
              remoteRevision: op.nextRevision + 1,
              localPayload: op.payload,
              remotePayload: { ...(op.payload ?? {}), title: 'Remote edit' },
              status: 'open',
              detectedAt: new Date().toISOString(),
            },
          };
        }
        seenEffects.add(op.operationId);
        return {
          operationId: op.operationId,
          status: 'acknowledged',
          authoritativeRevision: op.nextRevision,
        };
      });
    },
    async pull() {
      cursorSeq += 1;
      return { changes: [], nextCursor: `cur_${cursorSeq}` };
    },
    async lookupReceipt(operationId) {
      if (!seenEffects.has(operationId)) return null;
      return { operationId, status: 'acknowledged' };
    },
  };
}

export interface ConformanceSuiteResult {
  readonly adapterName: string;
  readonly passed: number;
  readonly failed: readonly string[];
}

/**
 * Reusable storage adapter conformance verification harness (`SDK-022`).
 */
export async function runStorageAdapterConformanceSuite(
  adapterName: string,
  createAdapter: () => SdkStorageAdapter,
): Promise<ConformanceSuiteResult> {
  const failures: string[] = [];
  let passed = 0;

  async function check(name: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
      passed += 1;
    } catch (err) {
      failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const scope: StorageScope = {
    workspaceId: 'ws-conformance',
    projectId: 'proj-conformance',
    replicaId: 'replica-conf-1',
    accountId: 'user-1',
  };

  await check('init-and-integrity', async () => {
    const a = createAdapter();
    await a.initialize(scope);
    const res = await a.verifyIntegrity();
    if (!res.ok) throw new Error(res.detail);
    await a.dispose();
  });

  await check('atomic-crud-and-duplicate-op-idempotency', async () => {
    const a = createAdapter();
    await a.initialize(scope);
    const rec: StoredRecordEnvelope = {
      id: 'r1',
      collection: 'tasks',
      data: { id: 'r1', title: 'Alpha' },
      revision: 1,
      deleted: false,
      updatedAt: new Date().toISOString(),
    };
    const op: PendingOperationRecord = {
      operationId: 'op-1',
      idempotencyKey: 'op-1',
      collection: 'tasks',
      recordId: 'r1',
      opType: 'create',
      baseRevision: 0,
      nextRevision: 1,
      payload: rec.data,
      fingerprint: 'fp1',
      status: 'pending_sync',
      createdAt: rec.updatedAt,
      attempts: 0,
    };
    const first = await a.applyAtomicMutation({ record: rec, operation: op });
    const dup = await a.applyAtomicMutation({ record: rec, operation: op });
    if (first.duplicate || !dup.duplicate) throw new Error('Duplicate detection failed.');
    const loaded = await a.get('tasks', 'r1');
    if (!loaded || loaded.data['title'] !== 'Alpha') throw new Error('Record readback mismatch.');
    await a.dispose();
  });

  await check('checkpoint-persistence-and-tombstone-filtering', async () => {
    const a = createAdapter();
    await a.initialize(scope);
    await a.setCheckpoint('cur_42');
    if ((await a.getCheckpoint()) !== 'cur_42') throw new Error('Checkpoint mismatch.');
    const tomb: StoredRecordEnvelope = {
      id: 'r2',
      collection: 'tasks',
      data: {},
      revision: 2,
      deleted: true,
      updatedAt: new Date().toISOString(),
    };
    await a.applyAtomicMutation({
      record: tomb,
      operation: {
        operationId: 'op-2',
        idempotencyKey: 'op-2',
        collection: 'tasks',
        recordId: 'r2',
        opType: 'remove',
        baseRevision: 1,
        nextRevision: 2,
        payload: null,
        fingerprint: 'fp2',
        status: 'pending_sync',
        createdAt: tomb.updatedAt,
        attempts: 0,
      },
    });
    const visible = await a.list('tasks');
    if (visible.length !== 0) throw new Error('Deleted tombstone leaked into default list().');
    const all = await a.list('tasks', { includeDeleted: true });
    if (all.length !== 1) throw new Error('Tombstone missing when includeDeleted=true.');
    await a.dispose();
  });

  return { adapterName, passed, failed: failures };
}
