import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CausalityEngine,
  ConflictDetectionEngine,
  analyzeConflictDependencies,
} from '@synclab/core';
import { LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteClockStore } from './node-clock-store.js';
import { NodeSqliteConflictStore } from './node-conflict-store.js';

const WS = '00000000-0000-4000-8000-0000000000a1';
const PRJ = '00000000-0000-4000-8000-0000000000b1';
const ACCT = '00000000-0000-4000-8000-0000000000a0';
const DEV_A = '00000000-0000-4000-8000-0000000000c1';
const DEV_B = '00000000-0000-4000-8000-0000000000c2';
const DEV_C = '00000000-0000-4000-8000-0000000000c3';
const COL_ID = '00000000-0000-4000-8000-0000000000d1';
const REC_1 = '00000000-0000-4000-8000-0000000000e1';
const NOW = '2026-12-28T12:00:00.000Z';
const T0 = BigInt(Date.parse(NOW));

function scopeFor(deviceId: string) {
  return { accountId: ACCT, workspaceId: WS, projectId: PRJ, deviceId, isGuest: false } as const;
}

describe('Multi-Device Real WAL SQLite Conflict Detection (Phase 17 Scenarios A–G)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-con17-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('persists, deduplicates, guards lifecycle, isolates dependencies & survives WAL reopen', () => {
    const rootA = makeDir();
    const rootB = makeDir();
    const rootC = makeDir();
    const detector = new ConflictDetectionEngine();
    const causality = new CausalityEngine();
    const base = { name: 'Laptop', quantity: 100, price: 45000 };

    const a1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_A), mode: 'node-file', rootDir: rootA });
    const b1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_B), mode: 'node-file', rootDir: rootB });
    const c1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_C), mode: 'node-file', rootDir: rootC });
    a1.open();
    b1.open();
    c1.open();

    let firstConflictId = '';
    try {
      expect(a1.getMetadata().schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
      expect(LOCAL_SCHEMA_VERSION).toBeGreaterThanOrEqual(11);

      const clkA = new NodeSqliteClockStore(a1, () => a1.createMutationStore());
      const clkB = new NodeSqliteClockStore(b1, () => b1.createMutationStore());
      const conA = new NodeSqliteConflictStore(a1, () => a1.createMutationStore());
      const domain = clkA.getCausalDomainId();

      const evA = clkA.advanceLocalMutation({
        replicaId: 'replica-a',
        eventId: 'evt-a1',
        operationId: 'op-a1',
        recordId: REC_1,
        physicalNowMs: T0,
        nowIso: NOW,
      });
      const evB = clkB.advanceLocalMutation({
        replicaId: 'replica-b',
        eventId: 'evt-b1',
        operationId: 'op-b1',
        recordId: REC_1,
        physicalNowMs: T0,
        nowIso: NOW,
      });

      // Scenario A: Same-field concurrent modification persisted atomically.
      const resOverlap = detector.detect({
        workspaceId: WS,
        projectId: PRJ,
        collectionId: COL_ID,
        recordId: REC_1,
        causalDomainId: domain,
        baseRevision: '1',
        basePayload: base,
        local: {
          operationId: 'op-a1',
          fingerprint: 'a'.repeat(64),
          mutationType: 'update',
          revision: '1',
          schemaVersion: 1,
          deletedAt: null,
          payload: { ...base, quantity: 90 },
          causalContext: evA.eventClock,
        },
        remote: {
          operationId: 'op-b1',
          fingerprint: 'b'.repeat(64),
          mutationType: 'update',
          revision: '2',
          schemaVersion: 1,
          deletedAt: null,
          payload: { ...base, quantity: 80 },
          causalContext: evB.eventClock,
        },
      });
      expect(resOverlap.kind).toBe('conflict');
      if (resOverlap.kind !== 'conflict') return;

      const p1 = conA.persistConflictEvidence(resOverlap.evidence, {
        observedBy: 'push-sync',
        nowIso: NOW,
      });
      expect(p1.deduplicated).toBe(false);
      firstConflictId = p1.conflictId;

      // Scenario D: Re-observing lost conflict ack deduplicates into exact same conflict case.
      const p2 = conA.persistConflictEvidence(resOverlap.evidence, {
        observedBy: 'retry-reconcile',
        nowIso: NOW,
      });
      expect(p2.deduplicated).toBe(true);
      expect(p2.conflictId).toBe(firstConflictId);

      // Phase 17 forbids resolving conflicts without verified Phase 18 resolution output.
      expect(conA.transitionLifecycle(firstConflictId, 'resolved')).toBe(false);

      // Scenario E: Crash inside conflict persistence rolls back cleanly (zero partial row).
      expect(() =>
        a1.transaction(() => {
          a1.createMutationStore()
            .prepare(
              `INSERT INTO local_conflict_observations (observation_id, conflict_id, observed_by, observed_at, note)
               VALUES ('obs-rollback', ?, 'crash-test', ?, 'should_rollback')`,
            )
            .run(firstConflictId, NOW);
          throw new Error('simulated crash mid conflict persistence');
        }),
      ).toThrow();

      // Scenario F: Dependency blocking isolates unrelated operations.
      const depImpact = analyzeConflictDependencies(
        [
          { operationId: 'op-a1', predecessorOperationId: null },
          { operationId: 'op-a2', predecessorOperationId: 'op-a1' },
          { operationId: 'op-c-independent', predecessorOperationId: null },
        ],
        ['op-a1'],
      );
      expect(depImpact.directBlockedIds).toEqual(['op-a2']);
      expect(depImpact.eligibleOperationIds).toEqual(['op-c-independent']);

      // Scenario B & C verified via detector
      const sC = causality.createInitialClockState('replica-c', domain, NOW);
      const clkC = causality.advanceLocalMutation(sC, T0, NOW).serializedEventClock;
      const ud = detector.detect({
        workspaceId: WS,
        projectId: PRJ,
        collectionId: COL_ID,
        recordId: REC_1,
        causalDomainId: domain,
        baseRevision: '1',
        basePayload: base,
        local: {
          operationId: 'op-a1',
          fingerprint: 'a'.repeat(64),
          mutationType: 'update',
          revision: '1',
          schemaVersion: 1,
          deletedAt: null,
          payload: { ...base, name: 'X' },
          causalContext: evA.eventClock,
        },
        remote: {
          operationId: 'op-c1',
          fingerprint: 'c'.repeat(64),
          mutationType: 'delete',
          revision: '2',
          schemaVersion: 1,
          deletedAt: NOW,
          payload: null,
          causalContext: clkC,
        },
      });
      expect(ud.kind).toBe('conflict');
      if (ud.kind === 'conflict') expect(ud.classification).toBe('concurrent_update_delete');
    } finally {
      a1.close();
      b1.close();
      c1.close();
    }

    // Reopen Device A WAL DB and confirm durable conflict case + observation count persisted.
    const a2 = new NodeSqliteAdapter({ scope: scopeFor(DEV_A), mode: 'node-file', rootDir: rootA });
    a2.open();
    try {
      const conA2 = new NodeSqliteConflictStore(a2, () => a2.createMutationStore());
      const cases = conA2.listConflicts(REC_1);
      expect(cases).toHaveLength(1);
      expect(cases[0]?.conflictId).toBe(firstConflictId);
      expect(cases[0]?.observationCount).toBe(2);
      expect(cases[0]?.overlappingFieldPaths).toEqual(['/quantity']);
    } finally {
      a2.close();
    }
  });
});
