import type { LocalRecord } from '@synclab/storage-contracts';
import {
  LocalMutationEngine,
  MemoryMutationStore,
  MemoryQueueStore,
  MemoryReconciliationStore,
  PersistentQueueEngine,
  PushSyncEngine,
  type MutationContext,
  type PushExecutionSummary,
  type PushTransportAdapter,
} from '@synclab/core';
import { generateOperationId } from '@synclab/protocol';
const COL_ID = '00000000-0000-4000-8000-0000000000d1';

export type LabNetworkMode = 'normal' | 'lose-response' | 'offline';

interface LabServerReceipt {
  readonly record: LocalRecord;
  readonly receiptId: string;
  readonly operationId: string;
  readonly fingerprint: string;
  readonly resultRevision: string;
  readonly changeLogSequence: string;
  readonly committedAt: string;
  readonly recordId: string;
  readonly opType: 'create' | 'update' | 'delete';
}

interface LabServerLedger {
  receipts: Map<string, LabServerReceipt>;
  revisions: Map<string, number>;
  changeSeq: number;
  changeLog: LabServerReceipt[];
}

export function createLedger(): LabServerLedger {
  return { receipts: new Map(), revisions: new Map(), changeSeq: 0, changeLog: [] };
}
export function createLab(
  context: MutationContext,
  networkModeRef: { current: LabNetworkMode },
  serverLedger = createLedger(),
) {
  const mutStore = new MemoryMutationStore(context, [
    {
      id: COL_ID,
      name: 'Inventory',
      slug: 'inventory',
      schemaDefinition: {
        required: ['product', 'qty'],
        properties: {
          product: { type: 'string', minLength: 1, maxLength: 60 },
          qty: { type: 'integer', minimum: 0 },
        },
      },
      schemaVersion: 1,
      conflictStrategy: 'manual',
      createdAt: '2026-12-28T12:00:00.000Z',
      updatedAt: '2026-12-28T12:00:00.000Z',
      archivedAt: null,
    },
  ]);
  const mutEngine = new LocalMutationEngine(mutStore);
  const qStore = new MemoryQueueStore(context);
  const qEngine = new PersistentQueueEngine(qStore);
  const recStore = new MemoryReconciliationStore(qStore, mutStore);

  const labTransport: PushTransportAdapter = {
    push: async (request) => {
      const started = performance.now();
      const curMode = networkModeRef.current;
      if (curMode === 'offline') {
        return {
          ok: false,
          httpStatus: null,
          requestId: request.requestId,
          batchId: request.batchId,
          encodedRequestBytes: JSON.stringify(request).length,
          durationMs: Math.round((performance.now() - started) * 100) / 100,
          error: {
            kind: 'network',
            category: 'outcome_unknown',
            code: 'NETWORK_OFFLINE',
            message: 'Disconnected before request reached server.',
          },
        };
      }

      const results = request.operations.map((op) => {
        const entry = qStore.getOperation(op.operationId);
        const record = mutStore.getRecord(op.recordId);
        if (!entry || !record) throw new Error('Operation or source record missing.');
        const existing = serverLedger.receipts.get(op.operationId);
        if (existing) {
          if (entry.fingerprint !== existing.fingerprint)
            throw new Error('Operation identity conflict.');
          return {
            operationId: op.operationId,
            status: 'duplicate' as const,
            originalResultRevision: existing.resultRevision,
            receiptId: existing.receiptId,
            changeLogSequence: existing.changeLogSequence,
          };
        }

        const nextRev = (serverLedger.revisions.get(op.recordId) ?? 0) + 1;
        serverLedger.revisions.set(op.recordId, nextRev);
        serverLedger.changeSeq += 1;
        const receipt: LabServerReceipt = {
          record: { ...record, serverRevision: nextRev },
          receiptId: generateOperationId(),
          operationId: op.operationId,
          fingerprint: entry.fingerprint,
          resultRevision: String(nextRev),
          changeLogSequence: String(serverLedger.changeSeq),
          committedAt: new Date().toISOString(),
          recordId: op.recordId,
          opType: op.operation.type,
        };
        serverLedger.receipts.set(op.operationId, receipt);
        serverLedger.changeLog.push(receipt);
        return {
          operationId: op.operationId,
          status: 'applied' as const,
          resultRevision: receipt.resultRevision,
          receiptId: receipt.receiptId,
          changeLogSequence: receipt.changeLogSequence,
        };
      });

      if (curMode === 'lose-response') {
        return {
          ok: false,
          httpStatus: null,
          requestId: request.requestId,
          batchId: request.batchId,
          encodedRequestBytes: JSON.stringify(request).length,
          durationMs: Math.round((performance.now() - started) * 100) / 100,
          error: {
            kind: 'timeout',
            category: 'outcome_unknown',
            code: 'RESPONSE_LOST_AFTER_COMMIT',
            message:
              'Authoritative receipt committed, but response was lost. Replay preserves idempotency.',
          },
        };
      }

      return {
        ok: true,
        httpStatus: 200,
        requestId: request.requestId,
        batchId: request.batchId,
        encodedRequestBytes: JSON.stringify(request).length,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        response: {
          messageType: 'sync.push.response',
          protocolVersion: 1,
          requestId: request.requestId,
          batchId: request.batchId,
          results,
        },
      };
    },
  };

  const pushEngine = new PushSyncEngine({
    queueEngine: qEngine,
    reconciliationStore: recStore,
    transport: labTransport,
    isOnline: () => networkModeRef.current !== 'offline',
  });

  return {
    context,
    collectionId: COL_ID,
    serverLedger,
    lastSync: '',
    generation: 1,
    busy: false,
    mutStore,
    mutEngine,
    qStore,
    qEngine,
    recStore,
    pushEngine,
    runs: [] as PushExecutionSummary[],
    pullCursor: '0',
    lastPullCount: 0,
    lastSyncMode: 'idle' as 'idle' | 'push' | 'pull' | 'bidirectional',
  };
}

/** Apply this lab's create-only inventory stream, including this replica's acknowledgements. */
export function pullInventory(lab: ReturnType<typeof createLab>) {
  const from = Number(lab.pullCursor);
  const entries = lab.serverLedger.changeLog.slice(from);
  lab.mutStore.runAtomic((tx) => {
    for (const [i, entry] of entries.entries()) {
      const local = tx.getRecord(entry.recordId);
      if (
        entry.opType !== 'create' ||
        entry.record.collectionId !== lab.collectionId ||
        entry.record.id !== entry.recordId ||
        entry.record.lastOperationId !== entry.operationId ||
        Number(entry.changeLogSequence) !== from + i + 1 ||
        (local && local.lastOperationId !== entry.operationId)
      )
        throw new Error('Cannot apply conflicting inventory changes.');
      tx.upsertRecord(entry.record);
      if (!local)
        tx.insertVersion({
          id: entry.recordId + ':v1',
          recordId: entry.recordId,
          localRevision: 1,
          payloadSnapshot: entry.record.payload,
          schemaVersion: 1,
          changeType: 'insert',
          createdAt: entry.record.createdAt,
        });
    }
  });
  lab.pullCursor = String(from + entries.length);
  lab.lastPullCount += entries.length;
  lab.lastSync = new Date().toISOString();
}
