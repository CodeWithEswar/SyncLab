import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalMutationEngine, PersistentQueueEngine, PushSyncEngine } from '@synclab/core';
import { LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { NodeSqliteMutationStore } from './node-mutation-store.js';
import { NodeSqliteQueueStore } from './node-queue-store.js';
import { NodeSqliteReconciliationStore } from './node-reconciliation-store.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';

const SCOPE = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: false,
} as const;
const COL_ID = '00000000-0000-4000-8000-0000000000d1';
const REC_ID = '00000000-0000-4000-8000-0000000000e1';
const OP_1 = '00000000-0000-4000-8000-0000000000f1';
const OP_2 = '00000000-0000-4000-8000-0000000000f2';
const EDITOR = { role: 'editor' as const, authState: 'cached' as const };

describe('Real file-backed SQLite Push Reconciliation integration (Phase 11)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-push-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('reconciles applied acks while preserving newer local edits and persists receipts across reopen', async () => {
    const rootDir = makeDir();
    const a1 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a1.open();
    expect(a1.getMetadata().schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
    expect(LOCAL_SCHEMA_VERSION).toBeGreaterThanOrEqual(6);

    a1.createCollection({ id: COL_ID, name: 'Inventory', slug: 'inventory' });
    const mutStore1 = new NodeSqliteMutationStore(a1, () => a1.createMutationStore());
    const mutEngine1 = new LocalMutationEngine(mutStore1);
    const qStore1 = new NodeSqliteQueueStore(a1, () => a1.createMutationStore());
    const qEngine1 = new PersistentQueueEngine(qStore1);
    const recStore1 = new NodeSqliteReconciliationStore(a1, () => a1.createMutationStore());

    expect(
      (
        await mutEngine1.execute(
          SCOPE,
          {
            type: 'create',
            operationId: OP_1,
            collectionId: COL_ID,
            recordId: REC_ID,
            payload: { item: 'Rice', qty: 100 },
            schemaVersion: 1,
          },
          { policy: EDITOR },
        )
      ).status,
    ).toBe('committed');

    const pushEngine = new PushSyncEngine({
      queueEngine: qEngine1,
      reconciliationStore: recStore1,
      transport: {
        push: async (req) => {
          // Concurrent local edit rev 2 happens while OP_1 is in flight!
          await mutEngine1.execute(
            SCOPE,
            {
              type: 'update',
              operationId: OP_2,
              collectionId: COL_ID,
              recordId: REC_ID,
              expectedLocalRevision: 1,
              payload: { item: 'Rice', qty: 80 },
              schemaVersion: 1,
            },
            { policy: EDITOR },
          );
          return {
            ok: true,
            httpStatus: 200,
            requestId: req.requestId,
            batchId: req.batchId,
            encodedRequestBytes: 256,
            durationMs: 3.1,
            response: {
              messageType: 'sync.push.response',
              protocolVersion: 1,
              requestId: req.requestId,
              batchId: req.batchId,
              results: [
                {
                  operationId: OP_1 as (typeof req.operations)[number]['operationId'],
                  status: 'applied',
                  resultRevision: '1',
                  receiptId: '00000000-0000-4000-8000-000000000777',
                  changeLogSequence: '1',
                },
              ],
            },
          };
        },
      },
    });

    const summary = await pushEngine.executePush({ ownerId: 'worker-node-1', maxBatches: 1 });
    try {
      expect(summary.lifecycle).toBe('completed');
      expect(summary.appliedCount).toBe(1);
      expect(summary.newerLocalEditsPreservedCount).toBe(1);
    } finally {
      a1.close();
    }

    // Reopen file-backed SQLite DB and verify all durable state
    const a2 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a2.open();
    const mutStore2 = new NodeSqliteMutationStore(a2, () => a2.createMutationStore());
    const qStore2 = new NodeSqliteQueueStore(a2, () => a2.createMutationStore());
    const recStore2 = new NodeSqliteReconciliationStore(a2, () => a2.createMutationStore());

    const rec = mutStore2.getRecord(REC_ID);
    expect(rec?.localRevision).toBe(2);
    expect(rec?.serverRevision).toBe(1);
    expect(rec?.payload['qty']).toBe(80); // newer local edit preserved verbatim!

    expect(qStore2.getOperation(OP_1)?.status).toBe('acknowledged');
    expect(qStore2.getOperation(OP_2)?.status).toBe('pending');
    expect(recStore2.listReceipts()).toHaveLength(1);
    expect(recStore2.listReceipts()[0]?.receiptId).toBe('00000000-0000-4000-8000-000000000777');
    expect(recStore2.listReceipts()[0]?.appliedToQueue).toBe(true);
    expect(a2.verifyIntegrity('full').ok).toBe(true);
    a2.close();
  });
});
