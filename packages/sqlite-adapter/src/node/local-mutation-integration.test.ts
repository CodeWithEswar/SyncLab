import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalMutationEngine, type FaultInjectionPoint } from '@synclab/core';
import { NodeSqliteMutationStore } from './node-mutation-store.js';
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
const OP_3 = '00000000-0000-4000-8000-0000000000f3';
const EDITOR = { role: 'editor' as const, authState: 'cached' as const };

describe('Real file-backed SQLite atomic mutation integration (Phase 09)', () => {
  const dirs: string[] = [];
  function makeDir() {
    const d = mkdtempSync(join(tmpdir(), 'synclab-mut-'));
    dirs.push(d);
    return d;
  }

  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('guarantees zero partial writes on every pre-commit fault injection on real SQLite WAL', async () => {
    const faults: FaultInjectionPoint[] = [
      'before-record',
      'after-record',
      'after-version',
      'before-outbox',
      'after-outbox',
      'before-commit',
    ];

    for (const fault of faults) {
      const rootDir = makeDir();
      const adapter = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
      adapter.open();
      adapter.createCollection({ id: COL_ID, name: 'Inventory', slug: 'inventory' });
      const store = new NodeSqliteMutationStore(adapter, () => adapter.createMutationStore());
      const engine = new LocalMutationEngine(store);

      const res = await engine.execute(
        SCOPE,
        {
          type: 'create',
          operationId: OP_1,
          collectionId: COL_ID,
          recordId: REC_ID,
          payload: { product: 'Rice', qty: 100 },
          schemaVersion: 1,
        },
        { policy: EDITOR, faultInjection: fault },
      );

      expect(res.status).toBe('rejected');
      expect(store.listRecords(COL_ID, { includeDeleted: true })).toHaveLength(0);
      expect(store.listOutbox()).toHaveLength(0);
      expect(store.listRecordHistory(REC_ID)).toHaveLength(0);
      adapter.close();
    }
  });

  it('persists record, version history, tombstones, sequence & outbox across file reopen + recovers lost response', async () => {
    const rootDir = makeDir();
    const a1 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a1.open();
    a1.createCollection({ id: COL_ID, name: 'Inventory', slug: 'inventory' });
    const s1 = new NodeSqliteMutationStore(a1, () => a1.createMutationStore());
    const e1 = new LocalMutationEngine(s1);

    const lost = await e1.execute(
      SCOPE,
      {
        type: 'create',
        operationId: OP_1,
        collectionId: COL_ID,
        recordId: REC_ID,
        payload: { product: 'Rice', qty: 100 },
        schemaVersion: 1,
      },
      { policy: EDITOR, faultInjection: 'after-commit-lost-response' },
    );
    expect(lost.status).toBe('unknown-outcome');

    // Close & reopen file-backed DB completely
    a1.close();
    const a2 = new NodeSqliteAdapter({ scope: SCOPE, mode: 'node-file', rootDir });
    a2.open();
    const s2 = new NodeSqliteMutationStore(a2, () => a2.createMutationStore());
    const e2 = new LocalMutationEngine(s2);

    // Recover committed mutation by operationId after reopen!
    const verified = e2.verifyOperationOutcome(OP_1);
    expect(verified.state).toBe('committed');

    // Update & Delete tombstone chained via predecessorOperationId
    expect(
      (
        await e2.execute(
          SCOPE,
          {
            type: 'update',
            operationId: OP_2,
            collectionId: COL_ID,
            recordId: REC_ID,
            expectedLocalRevision: 1,
            payload: { product: 'Rice', qty: 90 },
            schemaVersion: 1,
          },
          { policy: EDITOR },
        )
      ).status,
    ).toBe('committed');

    expect(
      (
        await e2.execute(
          SCOPE,
          {
            type: 'delete',
            operationId: OP_3,
            collectionId: COL_ID,
            recordId: REC_ID,
            expectedLocalRevision: 2,
            schemaVersion: 1,
          },
          { policy: EDITOR },
        )
      ).status,
    ).toBe('committed');

    const outbox = s2.listOutbox();
    expect(outbox.map((o) => o.localSequence)).toEqual([1, 2, 3]);
    expect(outbox[1]?.predecessorOperationId).toBe(OP_1);
    expect(outbox[2]?.predecessorOperationId).toBe(OP_2);
    expect(s2.listRecords(COL_ID)).toHaveLength(0);
    expect(s2.listRecords(COL_ID, { includeDeleted: true })).toHaveLength(1);
    expect(s2.listRecordHistory(REC_ID)).toHaveLength(3);
    expect(a2.verifyIntegrity('full').ok).toBe(true);
    a2.close();
  });
});
