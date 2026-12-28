import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BidirectionalSyncCoordinator,
  LocalMutationEngine,
  PersistentQueueEngine,
  PullSyncEngine,
  PushSyncEngine,
  type PullTransportAdapter,
  type PushTransportAdapter,
} from '@synclab/core';
import { formatScopedCursor, type ChangeEnvelopeV1 } from '@synclab/protocol';
import { NodeSqliteMutationStore } from './node-mutation-store.js';
import { NodeSqlitePullStore } from './node-pull-store.js';
import { NodeSqliteQueueStore } from './node-queue-store.js';
import { NodeSqliteReconciliationStore } from './node-reconciliation-store.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';

const WS = '00000000-0000-4000-8000-0000000000a1';
const PROJ = '00000000-0000-4000-8000-0000000000b1';
const ACCT = '00000000-0000-4000-8000-0000000000a0';
const COL = '00000000-0000-4000-8000-0000000000d1';
const REC = '00000000-0000-4000-8000-0000000000e1';
const OP_1 = '00000000-0000-4000-8000-0000000000f1';
const EDITOR = { role: 'editor' as const, authState: 'cached' as const };

describe('Phase 13 Lost-Response Replay & 3-Device Idempotency E2E (real WAL SQLite)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-idem-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('prevents duplicate authoritative effects when HTTP response is lost and Device A replays OP_1', async () => {
    let dropNextResponse = true;
    let seq = 0n;
    const receipts = new Map<string, { receiptId: string; rev: string; seq: string }>();
    const changeLog: ChangeEnvelopeV1[] = [];

    const transport: PushTransportAdapter & PullTransportAdapter = {
      push: async (req) => {
        const results = req.operations.map((op) => {
          const existing = receipts.get(op.operationId);
          if (existing) {
            return {
              operationId: op.operationId,
              status: 'duplicate' as const,
              originalResultRevision: existing.rev,
              receiptId: existing.receiptId,
              changeLogSequence: existing.seq,
            };
          }
          seq += 1n;
          const r = {
            receiptId: globalThis.crypto.randomUUID(),
            rev: '1',
            seq: seq.toString(10),
          };
          receipts.set(op.operationId, r);
          changeLog.push({
            sequence: r.seq,
            collectionId: op.collectionId,
            recordId: op.recordId,
            operationId: op.operationId,
            changeType: op.operation.type,
            recordRevision: '1',
            schemaVersion: op.schemaVersion,
            payload: op.operation.type === 'delete' ? null : { ...op.operation.payload },
            committedAt: new Date().toISOString(),
          });
          return {
            operationId: op.operationId,
            status: 'applied' as const,
            resultRevision: '1',
            receiptId: r.receiptId,
            changeLogSequence: r.seq,
          };
        });

        if (dropNextResponse) {
          dropNextResponse = false;
          return {
            ok: false,
            httpStatus: null,
            requestId: req.requestId,
            batchId: req.batchId,
            encodedRequestBytes: 128,
            durationMs: 15000,
            error: {
              kind: 'timeout',
              category: 'outcome_unknown',
              code: 'RESPONSE_LOST',
              message: 'Response lost after authoritative commit.',
            },
          };
        }

        return {
          ok: true,
          httpStatus: 200,
          requestId: req.requestId,
          batchId: req.batchId,
          encodedRequestBytes: 128,
          durationMs: 2.1,
          response: {
            messageType: 'sync.push.response',
            protocolVersion: 1,
            requestId: req.requestId,
            batchId: req.batchId,
            results,
          },
        };
      },
      pull: async (req) => {
        const after = req.cursor ? BigInt(req.cursor.split(':')[2] ?? '0') : 0n;
        const changes = changeLog.filter((c) => BigInt(c.sequence) > after);
        return {
          ok: true,
          httpStatus: 200,
          requestId: req.requestId,
          durationMs: 1.0,
          response: {
            messageType: 'sync.pull.response',
            protocolVersion: 1,
            requestId: req.requestId,
            streamId: req.streamId,
            changes,
            nextCursor: formatScopedCursor(WS, PROJ, seq),
            hasMore: false,
          },
        };
      },
    };

    const dirA = makeDir();
    const dirB = makeDir();
    const dirC = makeDir();

    const makeDev = (rootDir: string, deviceId: string) => {
      const scope = { accountId: ACCT, workspaceId: WS, projectId: PROJ, deviceId, isGuest: false };
      const adapter = new NodeSqliteAdapter({ scope, mode: 'node-file', rootDir });
      adapter.open();
      if (adapter.listCollections().length === 0) {
        adapter.createCollection({ id: COL, name: 'Ledger', slug: 'ledger' });
      }
      const db = () => adapter.createMutationStore();
      const mutStore = new NodeSqliteMutationStore(adapter, db);
      const mutEngine = new LocalMutationEngine(mutStore);
      const qStore = new NodeSqliteQueueStore(adapter, db);
      const qEngine = new PersistentQueueEngine(qStore);
      const recStore = new NodeSqliteReconciliationStore(adapter, db);
      const pullStore = new NodeSqlitePullStore(adapter, db);
      const pushEngine = new PushSyncEngine({
        queueEngine: qEngine,
        reconciliationStore: recStore,
        transport,
      });
      const pullEngine = new PullSyncEngine({ store: pullStore, transport });
      const coordinator = new BidirectionalSyncCoordinator({ pushEngine, pullEngine });
      return {
        adapter,
        mutStore,
        mutEngine,
        qStore,
        qEngine,
        recStore,
        pullStore,
        pushEngine,
        coordinator,
        ctx: { ...scope, protocolVersion: 1, streamId: 'default' },
      };
    };

    const a1 = makeDev(dirA, '00000000-0000-4000-8000-0000000000c1');
    const b1 = makeDev(dirB, '00000000-0000-4000-8000-0000000000c2');
    const c1 = makeDev(dirC, '00000000-0000-4000-8000-0000000000c3');

    try {
      await a1.mutEngine.execute(
        a1.ctx,
        {
          type: 'create',
          operationId: OP_1,
          collectionId: COL,
          recordId: REC,
          payload: { amount: 1000 },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );

      // 1. Push commits on server, response lost -> outcome_unknown preserving OP_1
      const lost = await a1.coordinator.run(a1.ctx, 'push_only', { ownerId: 'devA' });
      expect(lost.pushUnknownCount).toBe(1);
      expect(a1.qStore.getOperation(OP_1)?.status).toBe('outcome_unknown');
      expect(changeLog).toHaveLength(1);

      // 2. Requeue SAME operationId and replay -> duplicate ack reusing original receipt!
      a1.qEngine.transitionOperation({
        operationId: OP_1,
        toStatus: 'pending',
        actor: 'recovery',
      });
      const replay = await a1.coordinator.run(a1.ctx, 'push_only', { ownerId: 'devA' });
      expect(replay.pushAppliedCount).toBe(1);
      expect(a1.qStore.getOperation(OP_1)?.status).toBe('acknowledged');
      expect(receipts.size).toBe(1);
      expect(changeLog).toHaveLength(1); // ZERO duplicate change-log entries!

      // 3. Devices B & C pull authoritative change cleanly
      await b1.coordinator.run(b1.ctx, 'pull_only', { ownerId: 'devB' });
      await c1.coordinator.run(c1.ctx, 'pull_only', { ownerId: 'devC' });
      expect(b1.mutStore.getRecord(REC)?.payload['amount']).toBe(1000);
      expect(c1.mutStore.getRecord(REC)?.payload['amount']).toBe(1000);
    } finally {
      a1.adapter.close();
      b1.adapter.close();
      c1.adapter.close();
    }

    // 4. Reopen all 3 databases and confirm durable state survived
    const a2 = makeDev(dirA, '00000000-0000-4000-8000-0000000000c1');
    const b2 = makeDev(dirB, '00000000-0000-4000-8000-0000000000c2');
    const c2 = makeDev(dirC, '00000000-0000-4000-8000-0000000000c3');
    try {
      expect(a2.qStore.getOperation(OP_1)?.status).toBe('acknowledged');
      expect(a2.recStore.listReceipts()).toHaveLength(1);
      expect(b2.pullStore.getCheckpoint('default')?.cursorSequence).toBe('1');
      expect(c2.pullStore.getCheckpoint('default')?.cursorSequence).toBe('1');
    } finally {
      a2.adapter.close();
      b2.adapter.close();
      c2.adapter.close();
    }
  });
});
