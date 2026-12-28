import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CrashRecoveryEngine,
  DEFAULT_JOURNAL_RETENTION_POLICY,
  LocalMutationEngine,
  PersistentQueueEngine,
} from '@synclab/core';
import { LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { NodeSqliteMutationStore } from './node-mutation-store.js';
import { NodeSqliteQueueStore } from './node-queue-store.js';
import { NodeSqliteRecoveryStore } from './node-recovery-store.js';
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
const EDITOR = { role: 'editor' as const, authState: 'cached' as const };

describe('Real file-backed SQLite Crash Recovery & Journal (Phase 15)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-rec15-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('persists execution sessions, redacted journal, abandoned lease recovery, and integrity diagnostics across reopen', async () => {
    const rootDir = makeDir();
    const pastIso = '2026-12-28T10:00:00.000Z';
    const nowIso = '2026-12-28T12:00:00.000Z';
    let oldFence = 0;

    // Session 1: simulates crash without clean shutdown after claiming an operation.
    const a1 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a1.open();
    try {
      expect(a1.getMetadata().schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
      expect(LOCAL_SCHEMA_VERSION).toBeGreaterThanOrEqual(9);
      a1.createCollection({ id: COL_ID, name: 'Notes', slug: 'notes' });

      const db = () => a1.createMutationStore();
      const mutEngine = new LocalMutationEngine(new NodeSqliteMutationStore(a1, db));
      const qEngine = new PersistentQueueEngine(new NodeSqliteQueueStore(a1, db), {
        clock: () => new Date(pastIso),
      });
      const recStore = new NodeSqliteRecoveryStore(a1, db);

      recStore.startExecutionSession({
        sessionId: 'exec-1',
        executionGeneration: 1,
        runtimeType: 'test',
        nowIso: pastIso,
      });

      await mutEngine.execute(
        SCOPE,
        {
          type: 'create',
          operationId: OP_1,
          collectionId: COL_ID,
          recordId: REC_ID,
          payload: { title: 'private-note-content' },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );

      const claim = qEngine.claimNextBatch({ ownerId: 'crashed-worker', ttlMs: 1_000 });
      expect(claim.status).toBe('claimed');
      if (claim.status !== 'claimed') return;
      oldFence = claim.lease.fencingToken;

      recStore.appendJournalEntry({
        executionSessionId: 'exec-1',
        executionGeneration: 1,
        operationId: OP_1,
        eventType: 'operation_claimed',
        previousState: 'pending',
        nextState: 'claimed',
        executionOwner: 'crashed-worker',
        fencingToken: oldFence,
        recordedAt: pastIso,
        metadata: { accessToken: 'must-be-redacted', payload: { secret: 'hide' } },
      });
      // Intentionally omit closeExecutionSessionCleanly to simulate abrupt termination.
    } finally {
      a1.close();
    }

    // Session 2: reopen WAL DB, detect interrupted session, recover lease, verify invariants.
    const a2 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a2.open();
    try {
      const db = () => a2.createMutationStore();
      const recStore = new NodeSqliteRecoveryStore(a2, db);
      const qEngine = new PersistentQueueEngine(new NodeSqliteQueueStore(a2, db), {
        clock: () => new Date(nowIso),
      });

      recStore.startExecutionSession({
        sessionId: 'exec-2',
        executionGeneration: 2,
        runtimeType: 'test',
        nowIso,
      });

      const interrupted = recStore.detectInterruptedSessions('exec-2');
      expect(interrupted.map((s) => s.sessionId)).toContain('exec-1');

      const journalBefore = recStore.listJournalEntries({ operationId: OP_1 });
      expect(journalBefore[0]?.safeMetadata['accessToken']).toBe('[redacted]');
      expect(journalBefore[0]?.safeMetadata['payload']).toBe('[redacted]');

      const evidence = recStore.loadOperationRecoveryEvidence(Date.parse(nowIso));
      const diag = recStore.runIntegrityDiagnostics('full');
      expect(diag.every((d) => d.status === 'verified')).toBe(true);

      const engine = new CrashRecoveryEngine();
      const outcome = await engine.runStartupRecovery(
        {
          scope: SCOPE,
          databaseScope: SCOPE,
          executionSessionId: 'exec-2',
          recoverySessionId: 'rec-sess-2',
          executionGeneration: 2,
          triggerReason: 'interrupted_session_detected',
          schemaCompatible: true,
          sqliteIntegrityStatus: 'verified',
          sqliteIntegrityDetail: 'ok',
          isAuthenticated: true,
          isOnline: true,
          operations: evidence,
          checkpoint: null,
          nowIso,
        },
        {
          recoverAbandonedLeases: async (ids) =>
            recStore.recoverAbandonedLeases(ids, 'recovery-gen-2', nowIso).recoveredCount,
          persistRecoverySession: (s) => recStore.saveRecoverySession(s),
          appendJournalEntry: (e) =>
            recStore.appendJournalEntry({
              executionSessionId: e.executionSessionId,
              executionGeneration: e.executionGeneration,
              eventType: e.eventType,
              previousState: e.previousState,
              nextState: e.nextState,
              correlationId: e.correlationId,
              recordedAt: e.recordedAt,
              metadata: e.safeMetadata,
            }),
        },
      );

      expect(outcome.readiness.state).toBe('operational');
      expect(recStore.listRecoverySessions()[0]?.status).toBe('completed');

      // Stale worker with old fencing token MUST be rejected (`REC-010`, `REC-013`).
      const staleAttempt = qEngine.transitionOperation({
        operationId: OP_1,
        toStatus: 'in_flight',
        actor: 'crashed-worker',
        leaseOwnerId: 'crashed-worker',
        fencingToken: oldFence,
      });
      expect(staleAttempt.ok).toBe(false);

      // Unresolved operation journal entries are NOT eligible for pruning (`REC-025`).
      expect(
        recStore.countPrunableJournalEntries(
          DEFAULT_JOURNAL_RETENTION_POLICY,
          Date.parse('2030-01-01'),
        ),
      ).toBe(0);

      recStore.closeExecutionSessionCleanly('exec-2', nowIso);
      expect(recStore.detectInterruptedSessions('exec-2')).toEqual(
        expect.arrayContaining([expect.objectContaining({ sessionId: 'exec-1' })]),
      );
    } finally {
      a2.close();
    }
  });
});
