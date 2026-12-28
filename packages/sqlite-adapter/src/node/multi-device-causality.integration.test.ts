import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CausalityEngine } from '@synclab/core';
import { LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteClockStore } from './node-clock-store.js';

const WS = '00000000-0000-4000-8000-0000000000a1';
const PRJ = '00000000-0000-4000-8000-0000000000b1';
const ACCT = '00000000-0000-4000-8000-0000000000a0';
const DEV_A = '00000000-0000-4000-8000-0000000000c1';
const DEV_B = '00000000-0000-4000-8000-0000000000c2';
const DEV_C = '00000000-0000-4000-8000-0000000000c3';
const REC_1 = '00000000-0000-4000-8000-0000000000e1';
const NOW = '2026-12-28T12:00:00.000Z';
const T0 = BigInt(Date.parse(NOW));

function scopeFor(deviceId: string) {
  return { accountId: ACCT, workspaceId: WS, projectId: PRJ, deviceId, isGuest: false } as const;
}

describe('Multi-Device Real WAL SQLite Causality (Phase 16 Scenarios A–E)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-clk16-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('Scenarios A–E: concurrent offline edits, causal succession, duplicate safety, HLC regression & WAL reopen', () => {
    const engine = new CausalityEngine();
    const rootA = makeDir();
    const rootB = makeDir();
    const rootC = makeDir();

    const a1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_A), mode: 'node-file', rootDir: rootA });
    const b1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_B), mode: 'node-file', rootDir: rootB });
    const c1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_C), mode: 'node-file', rootDir: rootC });
    a1.open();
    b1.open();
    c1.open();

    let clockA1;
    let clockB1;
    let domainId;
    try {
      expect(a1.getMetadata().schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
      expect(LOCAL_SCHEMA_VERSION).toBeGreaterThanOrEqual(10);

      const storeA = new NodeSqliteClockStore(a1, () => a1.createMutationStore());
      const storeB = new NodeSqliteClockStore(b1, () => b1.createMutationStore());
      const storeC = new NodeSqliteClockStore(c1, () => c1.createMutationStore());
      domainId = storeA.getCausalDomainId();

      // Scenario A: Offline concurrent edits on A and B
      const resA1 = storeA.advanceLocalMutation({
        replicaId: 'replica-a',
        eventId: 'evt-a1',
        operationId: 'op-a1',
        recordId: REC_1,
        physicalNowMs: T0,
        nowIso: NOW,
      });
      const resB1 = storeB.advanceLocalMutation({
        replicaId: 'replica-b',
        eventId: 'evt-b1',
        operationId: 'op-b1',
        recordId: REC_1,
        physicalNowMs: T0,
        nowIso: NOW,
      });
      clockA1 = resA1.eventClock;
      clockB1 = resB1.eventClock;

      const cmp = engine.compareEvents(
        {
          eventId: 'evt-a1',
          causalDomainId: domainId,
          replicaId: 'replica-a',
          operationId: 'op-a1',
          recordId: REC_1,
          clock: clockA1,
          metadataComplete: true,
        },
        {
          eventId: 'evt-b1',
          causalDomainId: domainId,
          replicaId: 'replica-b',
          operationId: 'op-b1',
          recordId: REC_1,
          clock: clockB1,
          metadataComplete: true,
        },
      );
      expect(cmp.relationship).toBe('concurrent');

      // Scenario B: C observes A1, then writes C1 -> A1 strictly precedes C1
      const obs1 = storeC.observeRemoteEvent({
        replicaId: 'replica-c',
        eventId: 'evt-a1',
        operationId: 'op-a1',
        recordId: REC_1,
        remoteClock: clockA1,
        physicalNowMs: T0 + 1_000n,
        nowIso: NOW,
      });
      expect(obs1.duplicate).toBe(false);

      // Scenario C: Duplicate delivery must NOT advance replica clock (CLK-012)
      const dupObs = storeC.observeRemoteEvent({
        replicaId: 'replica-c',
        eventId: 'evt-a1',
        operationId: 'op-a1',
        recordId: REC_1,
        remoteClock: clockA1,
        physicalNowMs: T0 + 2_000n,
        nowIso: NOW,
      });
      expect(dupObs.duplicate).toBe(true);
      expect(dupObs.state.lamport).toBe(obs1.state.lamport);

      // Scenario D: Backward physical clock regression preserves HLC monotonicity (CLK-019)
      const resC1 = storeC.advanceLocalMutation({
        replicaId: 'replica-c',
        eventId: 'evt-c1',
        operationId: 'op-c1',
        recordId: REC_1,
        physicalNowMs: T0 - 50_000n,
        nowIso: NOW,
      });
      expect(resC1.state.hlc.physical).toBe(obs1.state.hlc.physical);
      expect(resC1.state.hlc.logical).toBeGreaterThan(obs1.state.hlc.logical);

      const seqCmp = engine.compareEvents(
        {
          eventId: 'evt-a1',
          causalDomainId: domainId,
          replicaId: 'replica-a',
          operationId: 'op-a1',
          recordId: REC_1,
          clock: clockA1,
          metadataComplete: true,
        },
        {
          eventId: 'evt-c1',
          causalDomainId: domainId,
          replicaId: 'replica-c',
          operationId: 'op-c1',
          recordId: REC_1,
          clock: resC1.eventClock,
          metadataComplete: true,
        },
      );
      expect(seqCmp.relationship).toBe('before');
    } finally {
      a1.close();
      b1.close();
      c1.close();
    }

    // Scenario E: Reopen WAL DB for Device C and verify durable clock restored intact (CLK-009)
    const c2 = new NodeSqliteAdapter({ scope: scopeFor(DEV_C), mode: 'node-file', rootDir: rootC });
    c2.open();
    try {
      const storeC2 = new NodeSqliteClockStore(c2, () => c2.createMutationStore());
      const restored = storeC2.getOrCreateClockState('replica-c', NOW);
      expect(restored.lamport).toBe(3n);
      expect(restored.vector.get('replica-a')).toBe(1n);
      expect(restored.vector.get('replica-c')).toBe(2n);
      expect(storeC2.listCausalEvents(REC_1)).toHaveLength(2);
    } finally {
      c2.close();
    }
  });
});
