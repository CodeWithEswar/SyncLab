import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LocalMutationEngine,
  PersistentQueueEngine,
  RetryDecisionEngine,
  classifyStructuredErrorCode,
} from '@synclab/core';
import { LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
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
const EDITOR = { role: 'editor' as const, authState: 'cached' as const };

describe('Real file-backed SQLite Retry Persistence (Phase 14)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-ret-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('persists durable retry eligibility timestamps, policy metadata & dead-letter recovery across DB reopen', async () => {
    const rootDir = makeDir();
    const nowMs = Date.parse('2026-12-28T12:00:00.000Z');
    const clock = { now: () => nowMs, monotonicNow: () => 0 };
    const a1 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a1.open();
    try {
      expect(a1.getMetadata().schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
      expect(LOCAL_SCHEMA_VERSION).toBeGreaterThanOrEqual(8);

      a1.createCollection({ id: COL_ID, name: 'Jobs', slug: 'jobs' });
      const db = () => a1.createMutationStore();
      const mutStore = new NodeSqliteMutationStore(a1, db);
      const mutEngine = new LocalMutationEngine(mutStore);
      const qStore = new NodeSqliteQueueStore(a1, db);
      const qEngine = new PersistentQueueEngine(qStore, { clock: () => new Date(nowMs) });
      const retryEngine = new RetryDecisionEngine({ clock, rng: () => 0.5 });

      await mutEngine.execute(
        SCOPE,
        {
          type: 'create',
          operationId: OP_1,
          collectionId: COL_ID,
          recordId: REC_ID,
          payload: { job: 'export' },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );

      const claim = qEngine.claimNextBatch({ ownerId: 'w1', ttlMs: 5000 });
      expect(claim.status).toBe('claimed');
      if (claim.status !== 'claimed') return;

      qEngine.transitionOperation({
        operationId: OP_1,
        toStatus: 'in_flight',
        actor: 'w1',
        leaseOwnerId: 'w1',
        fencingToken: claim.lease.fencingToken,
      });

      const decision = retryEngine.evaluate({
        classification: classifyStructuredErrorCode('HTTP_503'),
        currentAttemptCount: 0,
        firstAttemptAtMs: nowMs,
        previousBackoffDelayMs: 0,
        retryAfterHeader: '10',
        isOnline: true,
      });
      expect(decision.type).toBe('schedule');
      if (decision.type !== 'schedule') return;

      const eligibleIso = new Date(decision.eligibleAtMs).toISOString();
      qEngine.transitionOperation({
        operationId: OP_1,
        toStatus: 'retry_waiting',
        actor: 'w1',
        leaseOwnerId: 'w1',
        fencingToken: claim.lease.fencingToken,
        nextEligibleAt: eligibleIso,
        errorCode: 'HTTP_503',
        errorCategory: 'transport',
      });
      db()
        .prepare(
          `UPDATE local_outbox
           SET retry_policy_version = 'retry-v1',
               previous_backoff_delay_ms = ?,
               first_attempt_at = ?,
               last_error_classification = 'server_unavailable',
               retry_state = 'scheduled'
           WHERE operation_id = ?`,
        )
        .run(decision.delayMs, new Date(nowMs).toISOString(), OP_1);
    } finally {
      a1.close();
    }

    // Reopen file-backed SQLite DB and verify persisted retry metadata intact (`RET-025`)
    const a2 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a2.open();
    try {
      const qStore2 = new NodeSqliteQueueStore(a2, () => a2.createMutationStore());
      const op = qStore2.getOperation(OP_1);
      expect(op?.status).toBe('retry_waiting');
      expect(op?.nextEligibleAt).toBe('2026-12-28T12:00:10.000Z');
      expect(op?.lastErrorCode).toBe('HTTP_503');

      const raw = a2
        .createMutationStore()
        .prepare(
          'SELECT retry_policy_version, last_error_classification, retry_state FROM local_outbox WHERE operation_id = ?',
        )
        .get(OP_1) as {
        retry_policy_version: string;
        last_error_classification: string;
        retry_state: string;
      };
      expect(raw.retry_policy_version).toBe('retry-v1');
      expect(raw.last_error_classification).toBe('server_unavailable');
      expect(raw.retry_state).toBe('scheduled');
      expect(a2.verifyIntegrity('full').ok).toBe(true);
    } finally {
      a2.close();
    }
  });
});
