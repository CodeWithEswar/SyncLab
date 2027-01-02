import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteCrdtStore } from './node-crdt-store.js';

const WS = '00000000-0000-4000-8000-0000000000a1';
const PRJ = '00000000-0000-4000-8000-0000000000b1';
const ACCT = '00000000-0000-4000-8000-0000000000a0';
const DEV_A = '00000000-0000-4000-8000-0000000000c1';
const DEV_B = '00000000-0000-4000-8000-0000000000c2';
const DEV_C = '00000000-0000-4000-8000-0000000000c3';
const NOW = '2026-12-28T12:00:00.000Z';

function scopeFor(deviceId: string) {
  return { accountId: ACCT, workspaceId: WS, projectId: PRJ, deviceId, isGuest: false } as const;
}

describe('Multi-Device Real WAL SQLite CRDT Engine (Phase 19 Scenarios A–L)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-crdt19-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('converges G-Counter (5+3+7=15), OR-Set add-wins, dedups commands & survives WAL reopen', () => {
    const rootA = makeDir();
    const rootB = makeDir();
    const rootC = makeDir();
    const a1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_A), mode: 'node-file', rootDir: rootA });
    const b1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_B), mode: 'node-file', rootDir: rootB });
    const c1 = new NodeSqliteAdapter({ scope: scopeFor(DEV_C), mode: 'node-file', rootDir: rootC });
    a1.open();
    b1.open();
    c1.open();

    try {
      expect(a1.getMetadata().schemaVersion).toBe(LOCAL_SCHEMA_VERSION);
      expect(LOCAL_SCHEMA_VERSION).toBeGreaterThanOrEqual(13);

      const sA = new NodeSqliteCrdtStore(a1, () => a1.createMutationStore());
      const sB = new NodeSqliteCrdtStore(b1, () => b1.createMutationStore());
      const sC = new NodeSqliteCrdtStore(c1, () => c1.createMutationStore());

      // Scenario A & H: G-Counter 5 + 3 + 7 = 15 + duplicate local command ignored
      const cA = sA.applyLocalCommand({
        commandId: 'cmd-a1',
        recordId: 'cnt-1',
        recordIncarnation: 'inc-1',
        crdtType: 'g-counter',
        replicaId: 'A',
        eventId: 'e-a1',
        command: { amount: 5n },
        nowIso: NOW,
      });
      const cADup = sA.applyLocalCommand({
        commandId: 'cmd-a1',
        recordId: 'cnt-1',
        recordIncarnation: 'inc-1',
        crdtType: 'g-counter',
        replicaId: 'A',
        eventId: 'e-a1',
        command: { amount: 5n },
        nowIso: NOW,
      });
      expect(cADup.duplicateCommand).toBe(true);
      expect(cADup.projectedValue).toBe(5n);

      for (const recordId of ['cnt-1', 'other']) {
        expect(() =>
          sA.applyLocalCommand({
            commandId: 'cmd-a1',
            recordId,
            recordIncarnation: 'inc-1',
            crdtType: 'g-counter',
            replicaId: 'B',
            eventId: 'other-event',
            command: { amount: 100n },
          }),
        ).toThrow(/identity/);
      }
      expect(sA.loadEnvelope('other')).toBeNull();
      expect(() =>
        sA.applyLocalCommand({
          commandId: 'cmd-a1',
          recordId: 'cnt-1',
          recordIncarnation: 'inc-1',
          crdtType: 'g-counter',
          replicaId: 'A',
          eventId: 'e-a1',
          command: { amount: 99n },
        }),
      ).toThrow(/identity/);
      const write = { kind: 'write', physicalMs: 123n, logical: 0n, value: 'blue' };
      for (const [type, command] of [
        ['pn-counter', { kind: 'decrement', amount: 2n }],
        ['g-set', { kind: 'add', element: 'blue' }],
        ['lww-register', write],
        ['crdt-map', { field: 'displayName', command: write }],
      ] as const) {
        sA.applyLocalCommand({
          commandId: 'cmd-' + type,
          recordId: type,
          recordIncarnation: 'inc-1',
          crdtType: type,
          replicaId: 'A',
          eventId: 'ev-' + type,
          command,
        });
      }

      const cB = sB.applyLocalCommand({
        commandId: 'cmd-b1',
        recordId: 'cnt-1',
        recordIncarnation: 'inc-1',
        crdtType: 'g-counter',
        replicaId: 'B',
        eventId: 'e-b1',
        command: { amount: 3n },
        nowIso: NOW,
      });
      const cC = sC.applyLocalCommand({
        commandId: 'cmd-c1',
        recordId: 'cnt-1',
        recordIncarnation: 'inc-1',
        crdtType: 'g-counter',
        replicaId: 'C',
        eventId: 'e-c1',
        command: { amount: 7n },
        nowIso: NOW,
      });

      sA.mergeRemoteEnvelope(cB.envelope, NOW);
      const finalA = sA.mergeRemoteEnvelope(cC.envelope, NOW);
      expect(finalA.projectedValue).toBe(15n);

      // Repeated delivery produces changed=false and value stays 15
      const dupMerge = sA.mergeRemoteEnvelope(cB.envelope, NOW);
      expect(dupMerge.changed).toBe(false);
      expect(dupMerge.projectedValue).toBe(15n);

      // Cross-tenant rejection (CRDT-029)
      expect(() =>
        sA.mergeRemoteEnvelope(
          { ...cA.envelope, workspaceId: '00000000-0000-4000-8000-999999999999' },
          NOW,
        ),
      ).toThrow();

      // Scenario D & E: OR-Set concurrent add/remove add-wins & stale non-resurrection
      const orA1 = sA.applyLocalCommand({
        commandId: 'or-a1',
        recordId: 'tags-1',
        recordIncarnation: 'inc-1',
        crdtType: 'or-set',
        replicaId: 'A',
        eventId: 'oe-1',
        command: { kind: 'add', element: 'urgent' },
        nowIso: NOW,
      });
      const orB1 = sB.applyLocalCommand({
        commandId: 'or-b1',
        recordId: 'tags-1',
        recordIncarnation: 'inc-1',
        crdtType: 'or-set',
        replicaId: 'B',
        eventId: 'oe-2',
        command: { kind: 'add', element: 'urgent' },
        nowIso: NOW,
      });
      const orARem = sA.applyLocalCommand({
        commandId: 'or-a2',
        recordId: 'tags-1',
        recordIncarnation: 'inc-1',
        crdtType: 'or-set',
        replicaId: 'A',
        eventId: 'oe-3',
        command: { kind: 'remove', element: 'urgent' },
        nowIso: NOW,
      });
      // Stale state does NOT resurrect
      expect(sA.mergeRemoteEnvelope(orA1.envelope, NOW).projectedValue).toEqual([]);
      // Concurrent unobserved addition SURVIVES
      expect(sA.mergeRemoteEnvelope(orB1.envelope, NOW).projectedValue).toEqual(['urgent']);
      expect(orARem.projectedValue).toEqual([]);
    } finally {
      a1.close();
      b1.close();
      c1.close();
    }

    // Reopen WAL DB for Device A and confirm full durable CRDT state survived
    const a2 = new NodeSqliteAdapter({ scope: scopeFor(DEV_A), mode: 'node-file', rootDir: rootA });
    a2.open();
    try {
      const sA2 = new NodeSqliteCrdtStore(a2, () => a2.createMutationStore());
      expect(sA2.loadEnvelope('tags-1')?.state).toEqual({
        adds: { urgent: ['A:oe-1', 'B:oe-2'] },
        removedDots: ['A:oe-1'],
      });
      expect(sA2.loadEnvelope('pn-counter')?.state).toMatchObject({
        negative: { counts: { A: '2' } },
      });
      expect(sA2.loadEnvelope('g-set')?.state).toMatchObject({ elements: ['blue'] });
      expect(sA2.loadEnvelope('crdt-map')?.state).toMatchObject({
        displayName: { value: 'blue', eventId: 'ev-crdt-map' },
      });
      expect(sA2.loadEnvelope('lww-register')?.state).toMatchObject({
        value: 'blue',
        physicalMs: '123',
      });
      expect(sA2.loadEnvelope('cnt-1')?.state).toEqual({ counts: { A: '5', B: '3', C: '7' } });
    } finally {
      a2.close();
    }
  });
});
