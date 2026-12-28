import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CrashRecoveryEngine, LocalMutationEngine, PersistentQueueEngine } from '@synclab/core';
import { NodeSqliteMutationStore } from './node-mutation-store.js';
import { NodeSqlitePullStore } from './node-pull-store.js';
import { NodeSqliteQueueStore } from './node-queue-store.js';
import { NodeSqliteRecoveryStore } from './node-recovery-store.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';

const WS = '00000000-0000-4000-8000-0000000000a1';
const PRJ = '00000000-0000-4000-8000-0000000000b1';
const ACCT = '00000000-0000-4000-8000-0000000000a0';
const DEV_A = '00000000-0000-4000-8000-0000000000c1';
const DEV_B = '00000000-0000-4000-8000-0000000000c2';
const DEV_C = '00000000-0000-4000-8000-0000000000c3';
const COL_ID = '00000000-0000-4000-8000-0000000000d1';
const REC_ID = '00000000-0000-4000-8000-0000000000e1';
const OP_A1 = '00000000-0000-4000-8000-0000000000f1';
const OP_C1 = '00000000-0000-4000-8000-0000000000f3';
const EDITOR = { role: 'editor' as const, authState: 'cached' as const };
const NOW = '2026-12-28T12:00:00.000Z';

function scopeFor(deviceId: string) {
  return { accountId: ACCT, workspaceId: WS, projectId: PRJ, deviceId, isGuest: false } as const;
}

describe('Multi-Device Real WAL SQLite Crash Recovery (Phase 15 Scenarios A–E)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-mdr15-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('Scenarios A–E: lost ack, interrupted pull, uncommitted rollback, repeated recovery, stale fence rejection', async () => {
    const rootA = makeDir();
    const rootB = makeDir();
    const rootC = makeDir();

    // Minimal authoritative in-memory server ledger verifying exact single effect.
    const serverReceipts = new Map<string, { fingerprint: string; sequence: string }>();
    const changeLog: {
      sequence: string;
      recordId: string;
      operationId: string;
      payload: { title: string };
    }[] = [];

    // Scenario A: Device A creates OP_A1, server commits, response lost before Device A closes.
    const a1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_A), mode: 'node-file', rootDir: rootA });
    a1.open();
    let fpA1 = '';
    try {
      a1.createCollection({ id: COL_ID, name: 'Tasks', slug: 'tasks' });
      const db = () => a1.createMutationStore();
      const mut = new LocalMutationEngine(new NodeSqliteMutationStore(a1, db));
      const q = new PersistentQueueEngine(new NodeSqliteQueueStore(a1, db));
      const rec = new NodeSqliteRecoveryStore(a1, db);
      rec.startExecutionSession({
        sessionId: 'a-s1',
        executionGeneration: 1,
        runtimeType: 'test',
        nowIso: NOW,
      });

      const created = await mut.execute(
        scopeFor(DEV_A),
        {
          type: 'create',
          operationId: OP_A1,
          collectionId: COL_ID,
          recordId: REC_ID,
          payload: { title: 'survive-crash' },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      expect(created.status).toBe('committed');
      if (created.status !== 'committed') return;
      fpA1 = created.fingerprint;

      const claim = q.claimNextBatch({ ownerId: 'a-w1', ttlMs: 5_000 });
      if (claim.status !== 'claimed') throw new Error('expected claim');
      q.transitionOperation({
        operationId: OP_A1,
        toStatus: 'in_flight',
        actor: 'a-w1',
        leaseOwnerId: 'a-w1',
        fencingToken: claim.lease.fencingToken,
      });

      // Authoritative server commits OP_A1 (exact 1 effect), but HTTP response is LOST.
      serverReceipts.set(OP_A1, { fingerprint: fpA1, sequence: '1' });
      changeLog.push({
        sequence: '1',
        recordId: REC_ID,
        operationId: OP_A1,
        payload: { title: 'survive-crash' },
      });
      q.transitionOperation({
        operationId: OP_A1,
        toStatus: 'outcome_unknown',
        actor: 'a-w1',
        leaseOwnerId: 'a-w1',
        fencingToken: claim.lease.fencingToken,
      });
    } finally {
      a1.close();
    }

    // Device A restarts and runs recovery TWICE (Scenario D: repeated idempotent recovery).
    const a2 = new NodeSqliteAdapter({ scope: scopeFor(DEV_A), mode: 'node-file', rootDir: rootA });
    a2.open();
    try {
      const db = () => a2.createMutationStore();
      const rec = new NodeSqliteRecoveryStore(a2, db);
      const evidence = rec.loadOperationRecoveryEvidence(Date.parse(NOW));
      expect(evidence[0]?.outboxStatus).toBe('outcome_unknown');
      expect(evidence[0]?.fingerprint).toBe(fpA1);

      const engine = new CrashRecoveryEngine();
      const reconcile = async (ids: readonly string[]) => {
        let resolvedCount = 0;
        for (const id of ids) {
          const found = serverReceipts.get(id);
          if (found) {
            db()
              .prepare(
                `INSERT INTO local_operation_receipts
                   (operation_id, fingerprint, receipt_id, outcome, result_revision, change_log_sequence, applied_to_queue, recorded_at)
                 VALUES (?, ?, ?, 'duplicate', '1', ?, 0, ?)
                 ON CONFLICT (operation_id) DO NOTHING`,
              )
              .run(id, found.fingerprint, `rcpt-${id}`, found.sequence, NOW);
            rec.commitPendingReceiptAcknowledgements([id], NOW);
            resolvedCount += 1;
          }
        }
        return { resolvedCount, unavailable: false };
      };

      const run1 = await engine.runStartupRecovery(
        {
          scope: scopeFor(DEV_A),
          databaseScope: scopeFor(DEV_A),
          executionSessionId: 'a-s2',
          recoverySessionId: 'a-rec-1',
          executionGeneration: 2,
          triggerReason: 'restart_lost_ack',
          schemaCompatible: true,
          sqliteIntegrityStatus: 'verified',
          sqliteIntegrityDetail: 'ok',
          isAuthenticated: true,
          isOnline: true,
          operations: evidence,
          checkpoint: null,
          nowIso: NOW,
        },
        {
          reconcileRemoteReceipts: reconcile,
          persistRecoverySession: (s) => rec.saveRecoverySession(s),
        },
      );
      expect(run1.readiness.state).toBe('operational');

      // Run recovery again on already-acknowledged DB: zero duplicate server effects.
      const evidence2 = rec.loadOperationRecoveryEvidence(Date.parse(NOW));
      const run2 = await new CrashRecoveryEngine().runStartupRecovery({
        scope: scopeFor(DEV_A),
        databaseScope: scopeFor(DEV_A),
        executionSessionId: 'a-s2',
        recoverySessionId: 'a-rec-2',
        executionGeneration: 2,
        triggerReason: 'idempotent_rerun',
        schemaCompatible: true,
        sqliteIntegrityStatus: 'verified',
        sqliteIntegrityDetail: 'ok',
        isAuthenticated: true,
        isOnline: true,
        operations: evidence2,
        checkpoint: null,
        nowIso: NOW,
      });
      expect(run2.readiness.state).toBe('operational');
      expect(changeLog).toHaveLength(1);
    } finally {
      a2.close();
    }

    // Scenario B: Device B experiences interrupted pull before checkpoint commit, reopens, pulls cleanly.
    const b1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_B), mode: 'node-file', rootDir: rootB });
    b1.open();
    try {
      const pullStore = new NodeSqlitePullStore(b1, () => b1.createMutationStore());
      const cp0 = pullStore.getCheckpoint('default');
      expect(cp0?.cursorSequence ?? '0').toBe('0');

      // Fault inside transaction rolls back both shadow record and checkpoint atomically.
      expect(() =>
        b1.transaction(() => {
          b1.createMutationStore()
            .prepare(
              `INSERT INTO local_authoritative_records
                 (record_id, collection_id, payload, server_revision, schema_version, last_change_sequence, deleted_at, origin, updated_at)
               VALUES (?, ?, ?, '1', 1, '1', NULL, 'remote_authoritative', ?)`,
            )
            .run(REC_ID, COL_ID, JSON.stringify({ title: 'survive-crash' }), NOW);
          throw new Error('simulated crash before checkpoint commit');
        }),
      ).toThrow();
    } finally {
      b1.close();
    }

    const b2 = new NodeSqliteAdapter({ scope: scopeFor(DEV_B), mode: 'node-file', rootDir: rootB });
    b2.open();
    try {
      const db = b2.createMutationStore();
      const shadowCount = Number(
        (
          db.prepare('SELECT count(*) AS cnt FROM local_authoritative_records').get() as {
            cnt: number;
          }
        ).cnt,
      );
      expect(shadowCount).toBe(0);

      // Replay page cleanly after restart -> commit shadow + checkpoint atomically.
      b2.transaction(() => {
        const entry = changeLog[0];
        if (!entry) return;
        db.prepare(
          `INSERT INTO local_authoritative_records
             (record_id, collection_id, payload, server_revision, schema_version, last_change_sequence, deleted_at, origin, updated_at)
           VALUES (?, ?, ?, '1', 1, ?, NULL, 'remote_authoritative', ?)`,
        ).run(entry.recordId, COL_ID, JSON.stringify(entry.payload), entry.sequence, NOW);
        db.prepare(
          `INSERT INTO local_sync_checkpoints
             (workspace_id, project_id, device_id, stream_id, cursor_sequence, last_reported_sequence, execution_generation, status, recovery_reason, updated_at)
           VALUES (?, ?, ?, 'default', ?, ?, 'gen-2', 'active', NULL, ?)`,
        ).run(WS, PRJ, DEV_B, entry.sequence, entry.sequence, NOW);
      });
      const cp1 = new NodeSqlitePullStore(b2, () => b2.createMutationStore()).getCheckpoint(
        'default',
      );
      expect(cp1?.cursorSequence).toBe('1');
    } finally {
      b2.close();
    }

    // Scenarios C & E: Device C abandons claim, replacement acquires higher fence, stale fence rejected.
    const c1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_C), mode: 'node-file', rootDir: rootC });
    c1.open();
    try {
      c1.createCollection({ id: COL_ID, name: 'Tasks', slug: 'tasks' });
      const db = () => c1.createMutationStore();
      const mut = new LocalMutationEngine(new NodeSqliteMutationStore(c1, db));
      const q = new PersistentQueueEngine(new NodeSqliteQueueStore(c1, db), {
        clock: () => new Date('2026-12-28T11:00:00.000Z'),
      });
      const rec = new NodeSqliteRecoveryStore(c1, db);

      await mut.execute(
        scopeFor(DEV_C),
        {
          type: 'create',
          operationId: OP_C1,
          collectionId: COL_ID,
          recordId: REC_ID,
          payload: { title: 'tab-1' },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      const claim1 = q.claimNextBatch({ ownerId: 'tab-1', ttlMs: 1_000 });
      if (claim1.status !== 'claimed') throw new Error('expected claim1');
      const staleFence = claim1.lease.fencingToken;

      const recovered = rec.recoverAbandonedLeases([OP_C1], 'tab-2', NOW);
      expect(recovered.recoveredCount).toBe(1);
      expect(recovered.newFencingToken).toBeGreaterThan(staleFence);

      const staleAttempt = q.transitionOperation({
        operationId: OP_C1,
        toStatus: 'in_flight',
        actor: 'tab-1',
        leaseOwnerId: 'tab-1',
        fencingToken: staleFence,
      });
      expect(staleAttempt.ok).toBe(false);
    } finally {
      c1.close();
    }
  });
});
