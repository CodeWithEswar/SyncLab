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
  RealtimeWakeupCoalescer,
  SnapshotBootstrapEngine,
  type PullTransportAdapter,
  type PushTransportAdapter,
} from '@synclab/core';
import { formatScopedCursor, type ChangeEnvelopeV1, type SnapshotRecord } from '@synclab/protocol';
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
const EDITOR = { role: 'editor' as const, authState: 'cached' as const };

class FakeAuthoritativeServer {
  public seq = 0n;
  public changes: ChangeEnvelopeV1[] = [];
  public records = new Map<
    string,
    { payload: Record<string, unknown>; rev: bigint; deletedAt: string | null }
  >();

  public push: PushTransportAdapter['push'] = async (req) => {
    const results = req.operations.map((op) => {
      const existing = this.records.get(op.recordId);
      const nextRev = (existing?.rev ?? 0n) + 1n;
      this.seq += 1n;
      const now = new Date().toISOString();
      const payload =
        op.operation.type === 'delete' ? (existing?.payload ?? {}) : { ...op.operation.payload };
      const deletedAt = op.operation.type === 'delete' ? now : null;
      this.records.set(op.recordId, { payload, rev: nextRev, deletedAt });
      this.changes.push({
        sequence: this.seq.toString(10),
        collectionId: op.collectionId,
        recordId: op.recordId,
        operationId: op.operationId,
        changeType: op.operation.type,
        recordRevision: nextRev.toString(10),
        schemaVersion: op.schemaVersion,
        payload: op.operation.type === 'delete' ? null : payload,
        committedAt: now,
      });
      return {
        operationId: op.operationId,
        status: 'applied' as const,
        resultRevision: nextRev.toString(10),
        receiptId: globalThis.crypto.randomUUID(),
        changeLogSequence: this.seq.toString(10),
      };
    });
    return {
      ok: true,
      httpStatus: 200,
      requestId: req.requestId,
      batchId: req.batchId,
      encodedRequestBytes: 256,
      durationMs: 1.5,
      response: {
        messageType: 'sync.push.response',
        protocolVersion: 1,
        requestId: req.requestId,
        batchId: req.batchId,
        results,
      },
    };
  };

  public pull: PullTransportAdapter['pull'] = async (req) => {
    const after = req.cursor ? BigInt(req.cursor.split(':')[2] ?? '0') : 0n;
    const filtered = this.changes.filter((c) => BigInt(c.sequence) > after);
    const hasMore = filtered.length > req.limit;
    const slice = hasMore ? filtered.slice(0, req.limit) : filtered;
    const nextSeq =
      slice.length > 0
        ? (slice[slice.length - 1]?.sequence ?? after.toString(10))
        : this.seq.toString(10);
    return {
      ok: true,
      httpStatus: 200,
      requestId: req.requestId,
      durationMs: 1.2,
      response: {
        messageType: 'sync.pull.response',
        protocolVersion: 1,
        requestId: req.requestId,
        streamId: req.streamId,
        changes: slice,
        nextCursor: formatScopedCursor(WS, PROJ, nextSeq),
        hasMore,
      },
    };
  };

  public bootstrap: NonNullable<PullTransportAdapter['bootstrap']> = async (req) => {
    const boundary = this.seq.toString(10);
    const recs: SnapshotRecord[] = [...this.records.entries()].map(([id, r]) => ({
      collectionId: COL as SnapshotRecord['collectionId'],
      recordId: id as SnapshotRecord['recordId'],
      recordRevision: r.rev.toString(10),
      schemaVersion: 1,
      payload: r.payload,
      deletedAt: r.deletedAt,
      updatedAt: new Date().toISOString(),
    }));
    return {
      ok: true,
      httpStatus: 200,
      requestId: req.requestId,
      durationMs: 2.0,
      response: {
        messageType: 'sync.snapshot.response',
        protocolVersion: 1,
        requestId: req.requestId,
        manifest: {
          snapshotId: req.snapshotId ?? globalThis.crypto.randomUUID(),
          workspaceId: req.workspaceId,
          projectId: req.projectId,
          streamId: req.streamId,
          boundaryCursor: formatScopedCursor(WS, PROJ, boundary),
          totalRecords: recs.length,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          complete: true,
        },
        records: recs,
        nextAfterRecordId: null,
        hasMore: false,
      },
    };
  };
}

function openDevice(rootDir: string, deviceId: string, server: FakeAuthoritativeServer) {
  const scope = { accountId: ACCT, workspaceId: WS, projectId: PROJ, deviceId, isGuest: false };
  const adapter = new NodeSqliteAdapter({ scope, mode: 'node-file', rootDir });
  adapter.open();
  adapter.createCollection({ id: COL, name: 'Inventory', slug: 'inventory' });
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
    transport: server,
  });
  const pullEngine = new PullSyncEngine({ store: pullStore, transport: server });
  const bootstrapEngine = new SnapshotBootstrapEngine(pullStore, server);
  const coordinator = new BidirectionalSyncCoordinator({ pushEngine, pullEngine, bootstrapEngine });
  const ctx = { ...scope, protocolVersion: 1, streamId: 'default' };
  return {
    adapter,
    mutStore,
    mutEngine,
    qStore,
    pullStore,
    pushEngine,
    pullEngine,
    coordinator,
    ctx,
  };
}

describe('Real 3-Device Bidirectional SQLite Sync & Cross-Phase Integration (Phase 12)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-mdev-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('Scenario A–D: 3 devices sync create, preserve pending edits with conflict evidence, catch up, and honor tombstones with zero feedback loops', async () => {
    const server = new FakeAuthoritativeServer();
    const devA = openDevice(makeDir(), '00000000-0000-4000-8000-0000000000c1', server);
    const devB = openDevice(makeDir(), '00000000-0000-4000-8000-0000000000c2', server);
    const devC = openDevice(makeDir(), '00000000-0000-4000-8000-0000000000c3', server);

    try {
      // Scenario A: Device A creates offline -> pushes -> B & C pull
      await devA.mutEngine.execute(
        devA.ctx,
        {
          type: 'create',
          operationId: '00000000-0000-4000-8000-0000000000f1',
          collectionId: COL,
          recordId: REC,
          payload: { item: 'Rice', qty: 100 },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      await devA.coordinator.run(devA.ctx, 'bidirectional', { ownerId: 'devA' });
      await devB.coordinator.run(devB.ctx, 'pull_only', { ownerId: 'devB' });
      await devC.coordinator.run(devC.ctx, 'pull_only', { ownerId: 'devC' });

      expect(devB.mutStore.getRecord(REC)?.payload['qty']).toBe(100);
      expect(devC.mutStore.getRecord(REC)?.payload['qty']).toBe(100);
      // PULL-012: Zero feedback-loop outgoing outbox rows generated on B or C!
      expect(devB.qStore.listOperations()).toHaveLength(0);
      expect(devC.qStore.listOperations()).toHaveLength(0);

      // Scenario B: B edits offline while A commits newer authoritative update
      await devB.mutEngine.execute(
        devB.ctx,
        {
          type: 'update',
          operationId: '00000000-0000-4000-8000-0000000000f2',
          collectionId: COL,
          recordId: REC,
          expectedLocalRevision: 1,
          payload: { item: 'Rice', qty: 90 },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      await devA.mutEngine.execute(
        devA.ctx,
        {
          type: 'update',
          operationId: '00000000-0000-4000-8000-0000000000f3',
          collectionId: COL,
          recordId: REC,
          expectedLocalRevision: 1,
          payload: { item: 'Rice', qty: 80 },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      await devA.coordinator.run(devA.ctx, 'push_only', { ownerId: 'devA' });
      await devB.coordinator.run(devB.ctx, 'pull_only', { ownerId: 'devB' });

      // B's pending offline edit (qty 90) MUST be preserved while conflict evidence + shadow rev 2 recorded!
      expect(devB.mutStore.getRecord(REC)?.payload['qty']).toBe(90);
      expect(devB.pullStore.listShadowRecords()[0]?.payload['qty']).toBe(80);
      expect(devB.pullStore.listLocalConflicts()).toHaveLength(1);
      expect(devB.qStore.listOperations()).toHaveLength(1);

      // Scenario D: A deletes record -> C reconnects (Scenario C) & receives tombstone -> no resurrection
      await devA.mutEngine.execute(
        devA.ctx,
        {
          type: 'delete',
          operationId: '00000000-0000-4000-8000-0000000000f4',
          collectionId: COL,
          recordId: REC,
          expectedLocalRevision: 2,
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      await devA.coordinator.run(devA.ctx, 'push_only', { ownerId: 'devA' });
      await devC.coordinator.run(devC.ctx, 'pull_only', { ownerId: 'devC' });

      expect(devC.mutStore.getRecord(REC)?.deletedAt).not.toBeNull();
      expect(devC.pullStore.getCheckpoint('default')?.cursorSequence).toBe('3');
    } finally {
      devA.adapter.close();
      devB.adapter.close();
      devC.adapter.close();
    }
  });

  it('refuses to activate a partial snapshot at the page budget and preserves the old checkpoint', async () => {
    const server = new FakeAuthoritativeServer();
    const dev = openDevice(makeDir(), crypto.randomUUID(), server);
    try {
      const engine = new SnapshotBootstrapEngine(dev.pullStore, {
        pull: server.pull,
        async bootstrap(req) {
          const result = await server.bootstrap(req);
          const response = result.response;
          if (!response) throw new Error('Missing snapshot');
          const record: SnapshotRecord = {
            collectionId: COL as SnapshotRecord['collectionId'],
            recordId: REC as SnapshotRecord['recordId'],
            recordRevision: '1',
            schemaVersion: 1,
            payload: { title: 'Incomplete' },
            updatedAt: new Date().toISOString(),
            deletedAt: null,
          };
          return {
            ...result,
            response: {
              ...response,
              records: [record],
              manifest: { ...response.manifest, totalRecords: 2 },
              hasMore: true,
              nextAfterRecordId: record.recordId,
            },
          };
        },
      });
      const result = await engine.executeBootstrap(
        { ...dev.ctx, executionGeneration: crypto.randomUUID() },
        { maxPages: 1, pageSize: 1 },
      );
      expect(result.lifecycle).toBe('failed');
      expect(dev.pullStore.getCheckpoint('default')).toBeNull();
      expect(dev.mutStore.getRecord(REC)).toBeNull();
    } finally {
      dev.adapter.close();
    }
  });

  it('Scenario E & fault injection: snapshot bootstrap preserves pending ops, checkpoint rollback prevents partial advance, and Realtime coalesces bursts', async () => {
    const server = new FakeAuthoritativeServer();
    const devA = openDevice(makeDir(), '00000000-0000-4000-8000-0000000000c1', server);
    const devBoot = openDevice(makeDir(), '00000000-0000-4000-8000-0000000000c4', server);

    try {
      await devA.mutEngine.execute(
        devA.ctx,
        {
          type: 'create',
          operationId: '00000000-0000-4000-8000-0000000000f1',
          collectionId: COL,
          recordId: REC,
          payload: { item: 'Wheat', qty: 50 },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      await devA.coordinator.run(devA.ctx, 'push_only', { ownerId: 'devA' });

      // Bootstrap new device from consistent snapshot
      const bootRes = await devBoot.coordinator.run(devBoot.ctx, 'bootstrap', { ownerId: 'boot' });
      expect(bootRes.lifecycle).toBe('completed');
      expect(devBoot.mutStore.getRecord(REC)?.payload['qty']).toBe(50);
      expect(devBoot.pullStore.getCheckpoint('default')?.cursorSequence).toBe('1');

      // Fault injection before checkpoint commit -> entire pull rolls back cleanly!
      await devA.mutEngine.execute(
        devA.ctx,
        {
          type: 'update',
          operationId: '00000000-0000-4000-8000-0000000000f2',
          collectionId: COL,
          recordId: REC,
          expectedLocalRevision: 1,
          payload: { item: 'Wheat', qty: 40 },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      await devA.coordinator.run(devA.ctx, 'push_only', { ownerId: 'devA' });

      devBoot.pullStore.injectFaultBeforeCheckpoint = () => true;
      const failed = await devBoot.coordinator.run(devBoot.ctx, 'pull_only', { ownerId: 'boot' });
      expect(failed.lifecycle).toBe('failed');
      // Checkpoint MUST remain at 1 and record MUST remain at qty 50!
      expect(devBoot.pullStore.getCheckpoint('default')?.cursorSequence).toBe('1');
      expect(devBoot.mutStore.getRecord(REC)?.payload['qty']).toBe(50);

      // Recover cleanly on retry
      devBoot.pullStore.injectFaultBeforeCheckpoint = null;
      const recovered = await devBoot.coordinator.run(devBoot.ctx, 'pull_only', {
        ownerId: 'boot',
      });
      expect(recovered.lifecycle).toBe('completed');
      expect(devBoot.pullStore.getCheckpoint('default')?.cursorSequence).toBe('2');
      expect(devBoot.mutStore.getRecord(REC)?.payload['qty']).toBe(40);

      // Realtime wake-up coalescing collapses bursty notifications
      let triggers = 0;
      const coalescer = new RealtimeWakeupCoalescer(async () => {
        triggers += 1;
      }, 20);
      coalescer.notify();
      coalescer.notify();
      coalescer.notify();
      await new Promise((r) => setTimeout(r, 60));
      coalescer.dispose();
      expect(coalescer.getStats().receivedCount).toBe(3);
      expect(triggers).toBe(1);
    } finally {
      devA.adapter.close();
      devBoot.adapter.close();
    }
  });
});
