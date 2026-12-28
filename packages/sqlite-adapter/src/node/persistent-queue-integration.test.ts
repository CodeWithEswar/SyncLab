import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalMutationEngine, PersistentQueueEngine } from '@synclab/core';
import { deriveDatabaseId } from '@synclab/storage-contracts';
import { LOCAL_MIGRATIONS, LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { NodeSqliteMutationStore } from './node-mutation-store.js';
import { NodeSqliteQueueStore } from './node-queue-store.js';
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

describe('Real file-backed SQLite Persistent Queue & Inbox integration (Phase 10)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-que-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('migrates a real Phase 09 v4 database to v5 preserving pending outbox rows verbatim', () => {
    const rootDir = makeDir();
    const dbId = deriveDatabaseId(SCOPE);
    const dbPath = join(rootDir, `${dbId}.sqlite`);

    // Construct an authentic v4 database manually using migrations 1..4
    const v4 = new DatabaseSync(dbPath);
    v4.exec('PRAGMA foreign_keys = ON;');
    for (const mig of LOCAL_MIGRATIONS.filter((m) => m.version <= 4)) {
      v4.exec(mig.sql);
      v4.prepare(
        `INSERT INTO local_migrations (id, version, name, applied_at) VALUES (?, ?, ?, ?)`,
      ).run(mig.id, mig.version, mig.name, '2026-12-28T00:00:00.000Z');
    }
    v4.exec('PRAGMA user_version = 4;');
    v4.prepare(
      `INSERT INTO local_metadata
         (database_id, account_id, workspace_id, project_id, device_id, schema_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 4, '2026-12-28T00:00:00.000Z', '2026-12-28T00:00:00.000Z')`,
    ).run(dbId, SCOPE.accountId, SCOPE.workspaceId, SCOPE.projectId, SCOPE.deviceId);
    v4.prepare(
      `INSERT INTO local_collections (id, name, slug, created_at, updated_at)
       VALUES (?, 'Inventory', 'inventory', '2026-12-28T00:00:00.000Z', '2026-12-28T00:00:00.000Z')`,
    ).run(COL_ID);
    const fp = 'b'.repeat(64);
    const env = JSON.stringify({ operationId: OP_1, preserved: true });
    v4.prepare(
      `INSERT INTO local_outbox (
         operation_id, collection_id, record_id, operation_type, protocol_version,
         canonical_envelope, fingerprint, local_sequence, predecessor_operation_id,
         status, result_local_revision, created_at
       ) VALUES (?, ?, ?, 'create', 1, ?, ?, 1, NULL, 'pending', 1, '2026-12-28T01:02:03.000Z')`,
    ).run(OP_1, COL_ID, REC_ID, env, fp);
    v4.close();

    // Open with latest NodeSqliteAdapter
    const adapter = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    try {
      adapter.open();
      expect(adapter.getMetadata().schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
      expect(LOCAL_SCHEMA_VERSION).toBeGreaterThanOrEqual(5);

      const queueStore = new NodeSqliteQueueStore(adapter, () => adapter.createMutationStore());
      const ops = queueStore.listOperations();
      expect(ops).toHaveLength(1);
      const preserved = ops[0];
      expect(preserved?.operationId).toBe(OP_1);
      expect(preserved?.canonicalEnvelope).toBe(env);
      expect(preserved?.fingerprint).toBe(fp);
      expect(preserved?.status).toBe('pending');
      expect(preserved?.priority).toBe(10);
      expect(preserved?.fencingToken).toBe(0);
      expect(preserved?.dispatchAttemptCount).toBe(0);
      expect(adapter.verifyIntegrity('full').ok).toBe(true);
    } finally {
      adapter.close();
    }
  });

  it('persists claims, monotonic fencing tokens, stale-worker rejection, recovery, inbox dedup & reopen', async () => {
    const rootDir = makeDir();
    let now = new Date('2026-12-28T10:00:00.000Z');
    const a1 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a1.open();
    a1.createCollection({ id: COL_ID, name: 'Inventory', slug: 'inventory' });

    const mutStore = new NodeSqliteMutationStore(a1, () => a1.createMutationStore());
    const mutEngine = new LocalMutationEngine(mutStore);
    const qStore1 = new NodeSqliteQueueStore(a1, () => a1.createMutationStore());
    const qEngine1 = new PersistentQueueEngine(qStore1, {
      clock: () => now,
      capacityPolicy: { maxPendingOperations: 2, maxPendingBytes: 1_000_000, warnRatio: 0.5 },
    });

    // Helper capacity check enforcing QUE-019 without dropping pending ops
    const capacityCheck = (bytes: number) => {
      const cap = qEngine1.checkCapacity(bytes);
      return cap.canAccept
        ? null
        : { code: 'QUEUE_CAPACITY_EXCEEDED' as const, message: cap.reason ?? 'Queue full' };
    };

    expect(
      (
        await mutEngine.execute(
          SCOPE,
          {
            type: 'create',
            operationId: OP_1,
            collectionId: COL_ID,
            recordId: REC_ID,
            payload: { item: 'Rice', qty: 10 },
            schemaVersion: 1,
          },
          { policy: EDITOR, checkQueueCapacity: capacityCheck },
        )
      ).status,
    ).toBe('committed');

    expect(
      (
        await mutEngine.execute(
          SCOPE,
          {
            type: 'update',
            operationId: OP_2,
            collectionId: COL_ID,
            recordId: REC_ID,
            expectedLocalRevision: 1,
            payload: { item: 'Rice', qty: 20 },
            schemaVersion: 1,
          },
          { policy: EDITOR, checkQueueCapacity: capacityCheck },
        )
      ).status,
    ).toBe('committed');

    // 3rd mutation rejected cleanly because queue capacity is 2 — existing ops preserved!
    const overflow = await mutEngine.execute(
      SCOPE,
      {
        type: 'update',
        operationId: '00000000-0000-4000-8000-0000000000f3',
        collectionId: COL_ID,
        recordId: REC_ID,
        expectedLocalRevision: 2,
        payload: { item: 'Rice', qty: 30 },
        schemaVersion: 1,
      },
      { policy: EDITOR, checkQueueCapacity: capacityCheck },
    );
    expect(overflow.status).toBe('rejected');
    if (overflow.status === 'rejected') {
      expect(overflow.error.code).toBe('QUEUE_CAPACITY_EXCEEDED');
    }
    expect(qStore1.listOperations()).toHaveLength(2);

    // Atomic claim assigns monotonic fencing token 1
    const claim = qEngine1.claimNextBatch({ ownerId: 'worker-1', ttlMs: 5000, maxOperations: 5 });
    expect(claim.status).toBe('claimed');
    if (claim.status !== 'claimed') return;
    expect(claim.lease.fencingToken).toBe(1);
    expect(claim.operations.map((o) => o.operationId)).toEqual([OP_1, OP_2]);

    // Second worker cannot claim already-claimed ops
    const secondClaim = qEngine1.claimNextBatch({ ownerId: 'worker-2', ttlMs: 5000 });
    expect(secondClaim.status).toBe('empty');

    // Transition OP_1 -> in_flight; leave OP_2 claimed
    expect(
      qEngine1.transitionOperation({
        operationId: OP_1,
        toStatus: 'in_flight',
        actor: 'worker-1',
        leaseOwnerId: 'worker-1',
        fencingToken: 1,
      }).ok,
    ).toBe(true);

    // Inbox ingestion: dedup + incompatible duplicate quarantine
    const incoming = {
      workspaceId: SCOPE.workspaceId,
      projectId: SCOPE.projectId,
      streamId: 'main',
      change: {
        sequence: '10',
        collectionId: COL_ID,
        recordId: REC_ID,
        operationId: OP_1,
        changeType: 'create' as const,
        recordRevision: '10',
        schemaVersion: 1,
        payload: { item: 'Rice', qty: 10 },
        committedAt: '2026-12-28T10:00:00.000Z',
      },
    };
    expect((await qEngine1.ingestInboxChange(incoming)).status).toBe('received');
    expect((await qEngine1.ingestInboxChange(incoming)).status).toBe('deduplicated');
    expect(
      (
        await qEngine1.ingestInboxChange({
          ...incoming,
          change: { ...incoming.change, payload: { item: 'Rice', qty: 999 } },
        })
      ).status,
    ).toBe('quarantined');

    // Close and reopen file-backed DB completely
    a1.close();
    now = new Date('2026-12-28T10:00:20.000Z');
    const a2 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a2.open();
    const qStore2 = new NodeSqliteQueueStore(a2, () => a2.createMutationStore());
    const qEngine2 = new PersistentQueueEngine(qStore2, { clock: () => now });

    // Stale claim recovery across reopen!
    const recovery = qEngine2.recoverStaleClaims();
    expect(recovery.markedOutcomeUnknown).toEqual([OP_1]);
    expect(recovery.recoveredToPending).toEqual([OP_2]);
    expect(qStore2.getOperation(OP_1)?.status).toBe('outcome_unknown');
    expect(qStore2.getOperation(OP_2)?.status).toBe('pending');
    expect(qStore2.listInboxEntries()).toHaveLength(1);
    expect(qStore2.listInboxEntries()[0]?.status).toBe('quarantined');
    expect(qStore2.listEvents().length).toBeGreaterThanOrEqual(5);
    expect(a2.verifyIntegrity('full').ok).toBe(true);
    a2.close();
  });
});
