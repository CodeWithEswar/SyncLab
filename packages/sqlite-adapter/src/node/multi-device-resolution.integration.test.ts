import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CausalityEngine,
  ConflictDetectionEngine,
  ConflictResolutionEngine,
  DEFAULT_CONSERVATIVE_POLICY,
  reconcileResolvedDependencies,
} from '@synclab/core';
import { LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteConflictStore } from './node-conflict-store.js';
import { NodeSqliteResolutionStore } from './node-resolution-store.js';

const WS = '00000000-0000-4000-8000-0000000000a1';
const PRJ = '00000000-0000-4000-8000-0000000000b1';
const ACCT = '00000000-0000-4000-8000-0000000000a0';
const DEV_A = '00000000-0000-4000-8000-0000000000c1';
const COL_ID = '00000000-0000-4000-8000-0000000000d1';
const REC_1 = '00000000-0000-4000-8000-0000000000e1';
const NOW = '2026-12-28T12:00:00.000Z';
const T0 = BigInt(Date.parse(NOW));

const SCOPE_A = {
  accountId: ACCT,
  workspaceId: WS,
  projectId: PRJ,
  deviceId: DEV_A,
  isGuest: false,
} as const;

describe('Real WAL SQLite Conflict Resolution & Reconciliation (Phase 18)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-res18-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('commits atomic resolution, replays idempotently, rejects races/mismatch, reevaluates deps & survives WAL reopen', () => {
    const rootA = makeDir();
    const causality = new CausalityEngine();
    const detector = new ConflictDetectionEngine();
    const resolver = new ConflictResolutionEngine();
    const domain = `${WS}:${PRJ}`;

    const clkA = causality.advanceLocalMutation(
      causality.createInitialClockState('rep-a', domain, NOW),
      T0,
      NOW,
    ).serializedEventClock;
    const clkB = causality.advanceLocalMutation(
      causality.createInitialClockState('rep-b', domain, NOW),
      T0,
      NOW,
    ).serializedEventClock;

    const a1 = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'node-file', rootDir: rootA });
    a1.open();
    let conflictId = '';
    let resolutionId = '';
    try {
      expect(a1.getMetadata().schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
      expect(LOCAL_SCHEMA_VERSION).toBeGreaterThanOrEqual(12);

      const conStore = new NodeSqliteConflictStore(a1, () => a1.createMutationStore());
      const resStore = new NodeSqliteResolutionStore(a1, () => a1.createMutationStore());

      const detected = detector.detect({
        workspaceId: WS,
        projectId: PRJ,
        collectionId: COL_ID,
        recordId: REC_1,
        causalDomainId: domain,
        baseRevision: '1',
        basePayload: { name: 'Laptop', quantity: 100 },
        local: {
          operationId: 'op-a',
          fingerprint: 'a'.repeat(64),
          mutationType: 'update',
          revision: '1',
          schemaVersion: 1,
          deletedAt: null,
          payload: { name: 'Laptop', quantity: 90 },
          clock: clkA,
          causalContext: clkA,
        } as Parameters<typeof detector.detect>[0]['local'],
        remote: {
          operationId: 'op-b',
          fingerprint: 'b'.repeat(64),
          mutationType: 'update',
          revision: '2',
          schemaVersion: 1,
          deletedAt: null,
          payload: { name: 'Laptop', quantity: 80 },
          causalContext: clkB,
        },
      });
      expect(detected.kind).toBe('conflict');
      if (detected.kind !== 'conflict') return;

      const persisted = conStore.persistConflictEvidence(detected.evidence, {
        observedBy: 'sync-engine',
        nowIso: NOW,
      });
      conflictId = persisted.conflictId;

      // Operation-based merge: base 100, current authoritative 80 (op-b already applied -20), apply -10 -> 70!
      const preview = resolver.previewResolution(
        {
          conflictId,
          evidenceVersion: 1,
          workspaceId: WS,
          projectId: PRJ,
          collectionId: COL_ID,
          recordId: REC_1,
          recordIncarnation: 'inc-1',
          domainKind: 'inventory',
          classification: detected.classification,
          authoritativeRevision: '2',
          schemaVersion: 1,
          policy: DEFAULT_CONSERVATIVE_POLICY,
          basePayload: { name: 'Laptop', quantity: 100 },
          local: {
            replicaId: 'rep-a',
            operationId: 'op-a',
            fingerprint: 'a'.repeat(64),
            revision: '1',
            deletedAt: null,
            payload: { name: 'Laptop', quantity: 90 },
            clock: clkA,
          },
          remote: {
            replicaId: 'rep-b',
            operationId: 'op-b',
            fingerprint: 'b'.repeat(64),
            revision: '2',
            deletedAt: null,
            payload: { name: 'Laptop', quantity: 80 },
            clock: clkB,
          },
          explicitOperations: [
            { operationId: 'op-a', recordIncarnation: 'inc-1', delta: -10 },
            { operationId: 'op-b', recordIncarnation: 'inc-1', delta: -20 },
          ],
          alreadyAppliedOperationIds: new Set(['op-b']),
        },
        'operation-based-merge',
      );
      expect(preview.decision.kind).toBe('proposed');
      if (preview.decision.kind !== 'proposed') return;

      // Scenario B: Commit yields quantity 70 atomically.
      const c1 = resStore.commitResolution({
        resolutionRequestId: 'req-res-1',
        actorId: 'user-owner',
        plan: preview.decision.plan,
        resultRevision: '3',
        reason: 'Apply combined verified sales adjustments',
        nowIso: NOW,
      });
      expect(c1.status).toBe('committed');
      if (c1.status !== 'committed') return;
      expect(c1.record.proposedPayload?.['quantity']).toBe(70);
      resolutionId = c1.record.resolutionId;

      // Scenario E: Lost acknowledgement replay returns original receipt without duplicate effect.
      const replay = resStore.commitResolution({
        resolutionRequestId: 'req-res-1',
        actorId: 'user-owner',
        plan: preview.decision.plan,
        resultRevision: '3',
        reason: 'Retry after lost response',
        nowIso: NOW,
      });
      expect(replay.status).toBe('replayed');
      if (replay.status === 'replayed') {
        expect(replay.record.resolutionId).toBe(resolutionId);
      }

      // Idempotency mismatch rejected.
      const mismatch = resStore.commitResolution({
        resolutionRequestId: 'req-res-1',
        actorId: 'user-owner',
        plan: { ...preview.decision.plan, planFingerprint: 'tampered-fp' },
        resultRevision: '4',
        reason: 'Tampered',
        nowIso: NOW,
      });
      expect(mismatch.status).toBe('rejected');
      if (mismatch.status === 'rejected') {
        expect(mismatch.code).toBe('IDEMPOTENCY_FINGERPRINT_MISMATCH');
      }

      // Scenario D: Concurrent second user attempting to resolve already-resolved conflict rejected.
      const race = resStore.commitResolution({
        resolutionRequestId: 'req-res-2',
        actorId: 'user-admin',
        plan: preview.decision.plan,
        resultRevision: '4',
        reason: 'Stale second user',
        nowIso: NOW,
      });
      expect(race.status).toBe('rejected');
      if (race.status === 'rejected') expect(race.code).toBe('ALREADY_RESOLVED');

      // Scenario G: Selective dependency reevaluation.
      const deps = reconcileResolvedDependencies({
        resolvedPredecessorRevision: '3',
        predecessorDeleted: false,
        descendants: [
          { operationId: 'dep-ok', baseRevision: '3', mutationType: 'update' },
          { operationId: 'dep-stale', baseRevision: '1', mutationType: 'update' },
        ],
      });
      expect(deps).toEqual([
        { operationId: 'dep-ok', outcome: 'eligible' },
        { operationId: 'dep-stale', outcome: 'replan_required' },
      ]);
    } finally {
      a1.close();
    }

    // Reopen WAL DB and verify durable resolution + resolved conflict status survived.
    const a2 = new NodeSqliteAdapter({ scope: SCOPE_A, mode: 'node-file', rootDir: rootA });
    a2.open();
    try {
      const conStore2 = new NodeSqliteConflictStore(a2, () => a2.createMutationStore());
      const resStore2 = new NodeSqliteResolutionStore(a2, () => a2.createMutationStore());
      expect(conStore2.listConflicts(REC_1)[0]?.lifecycleState).toBe('resolved');
      const history = resStore2.listByConflict(conflictId);
      expect(history).toHaveLength(1);
      expect(history[0]?.resolutionId).toBe(resolutionId);
    } finally {
      a2.close();
    }
  });
});
