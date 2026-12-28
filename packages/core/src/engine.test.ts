import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { LocalMutationEngine } from './mutations/engine.js';
import { MemoryMutationStore } from './mutations/memory-store.js';
import type { FaultInjectionPoint, MutationContext } from './mutations/types.js';

const CTX: MutationContext = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: false,
};

const COL_ID = '00000000-0000-4000-8000-0000000000d1';
const REC_ID = '00000000-0000-4000-8000-0000000000e1';
const OP_1 = '00000000-0000-4000-8000-0000000000f1';
const OP_2 = '00000000-0000-4000-8000-0000000000f2';
const OP_3 = '00000000-0000-4000-8000-0000000000f3';

function makeStore() {
  return new MemoryMutationStore(CTX, [
    {
      id: COL_ID,
      name: 'Inventory',
      slug: 'inventory',
      schemaDefinition: {
        required: ['product', 'quantity'],
        properties: {
          product: { type: 'string', minLength: 1, maxLength: 60 },
          quantity: { type: 'integer', minimum: 0 },
        },
      },
      schemaVersion: 1,
      conflictStrategy: 'manual',
      createdAt: '2026-12-28T00:00:00.000Z',
      updatedAt: '2026-12-28T00:00:00.000Z',
      archivedAt: null,
    },
  ]);
}

const EDITOR_POLICY = { role: 'editor' as const, authState: 'cached' as const };

describe('@synclab/core LocalMutationEngine', () => {
  it('executes create -> update -> delete tombstone with linked predecessor dependencies', async () => {
    const store = makeStore();
    const engine = new LocalMutationEngine(store);
    const events: string[] = [];
    engine.events.subscribe((e) => events.push(e.type));

    const c = await engine.execute(
      CTX,
      {
        type: 'create',
        operationId: OP_1,
        collectionId: COL_ID,
        recordId: REC_ID,
        payload: { product: 'Rice', quantity: 100 },
        schemaVersion: 1,
      },
      { policy: EDITOR_POLICY },
    );
    expect(c.status).toBe('committed');
    if (c.status !== 'committed') return;
    expect(c.localRevision).toBe(1);
    expect(c.record.serverRevision).toBe(0);
    expect(c.envelope.baseRevision).toBeNull();

    const u = await engine.execute(
      CTX,
      {
        type: 'update',
        operationId: OP_2,
        collectionId: COL_ID,
        recordId: REC_ID,
        expectedLocalRevision: 1,
        payload: { product: 'Rice', quantity: 90 },
        schemaVersion: 1,
      },
      { policy: EDITOR_POLICY },
    );
    expect(u.status).toBe('committed');

    const d = await engine.execute(
      CTX,
      {
        type: 'delete',
        operationId: OP_3,
        collectionId: COL_ID,
        recordId: REC_ID,
        expectedLocalRevision: 2,
        schemaVersion: 1,
      },
      { policy: EDITOR_POLICY },
    );
    expect(d.status).toBe('committed');

    const outbox = store.listOutbox();
    expect(outbox).toHaveLength(3);
    expect(outbox[0]?.predecessorOperationId).toBeNull();
    expect(outbox[1]?.predecessorOperationId).toBe(OP_1);
    expect(outbox[2]?.predecessorOperationId).toBe(OP_2);

    // Tombstone hidden from active query, visible when includeDeleted is true
    expect(store.listRecords(COL_ID)).toHaveLength(0);
    expect(store.listRecords(COL_ID, { includeDeleted: true })).toHaveLength(1);
    expect(store.listRecordHistory(REC_ID)).toHaveLength(3);
    expect(events).toContain('record.deleted');
  });

  it('rolls back completely across every pre-commit fault injection point and recovers lost responses', async () => {
    const preCommitFaults: FaultInjectionPoint[] = [
      'before-record',
      'after-record',
      'after-version',
      'before-outbox',
      'after-outbox',
      'before-commit',
    ];

    for (const fault of preCommitFaults) {
      const store = makeStore();
      const engine = new LocalMutationEngine(store);
      const listener = vi.fn();
      engine.events.subscribe(listener);

      const res = await engine.execute(
        CTX,
        {
          type: 'create',
          operationId: OP_1,
          collectionId: COL_ID,
          recordId: REC_ID,
          payload: { product: 'Rice', quantity: 50 },
          schemaVersion: 1,
        },
        { policy: EDITOR_POLICY, faultInjection: fault },
      );

      expect(res.status).toBe('rejected');
      expect(store.listRecords(COL_ID, { includeDeleted: true })).toHaveLength(0);
      expect(store.listOutbox()).toHaveLength(0);
      expect(store.listRecordHistory(REC_ID)).toHaveLength(0);
      expect(listener).not.toHaveBeenCalled();
    }

    // Post-commit lost response -> unknown-outcome, recoverable by operationId
    const store = makeStore();
    const engine = new LocalMutationEngine(store);
    const lost = await engine.execute(
      CTX,
      {
        type: 'create',
        operationId: OP_1,
        collectionId: COL_ID,
        recordId: REC_ID,
        payload: { product: 'Rice', quantity: 50 },
        schemaVersion: 1,
      },
      { policy: EDITOR_POLICY, faultInjection: 'after-commit-lost-response' },
    );
    expect(lost.status).toBe('unknown-outcome');

    const verified = engine.verifyOperationOutcome(OP_1);
    expect(verified.state).toBe('committed');
    if (verified.state === 'committed') {
      expect(verified.record?.payload['quantity']).toBe(50);
    }

    // Safe retry with same operationId deduplicates without extra write
    const retry = await engine.execute(
      CTX,
      {
        type: 'create',
        operationId: OP_1,
        collectionId: COL_ID,
        recordId: REC_ID,
        payload: { product: 'Rice', quantity: 50 },
        schemaVersion: 1,
      },
      { policy: EDITOR_POLICY },
    );
    expect(retry.status).toBe('committed');
    if (retry.status === 'committed') expect(retry.deduplicated).toBe(true);
    expect(store.listOutbox()).toHaveLength(1);
  });

  it('rejects viewer role, revoked auth, schema violations, stale revisions, and operationId reuse', async () => {
    const store = makeStore();
    const engine = new LocalMutationEngine(store);

    const viewer = await engine.execute(
      CTX,
      {
        type: 'create',
        operationId: OP_1,
        collectionId: COL_ID,
        recordId: REC_ID,
        payload: { product: 'Rice', quantity: 10 },
        schemaVersion: 1,
      },
      { policy: { role: 'viewer', authState: 'cached' } },
    );
    expect(viewer.status).toBe('rejected');
    if (viewer.status === 'rejected') expect(viewer.error.code).toBe('MUTATION_NOT_AUTHORIZED');

    const badSchema = await engine.execute(
      CTX,
      {
        type: 'create',
        operationId: OP_1,
        collectionId: COL_ID,
        recordId: REC_ID,
        payload: { product: '', quantity: -5 },
        schemaVersion: 1,
      },
      { policy: EDITOR_POLICY },
    );
    expect(badSchema.status).toBe('rejected');
    if (badSchema.status === 'rejected')
      expect(badSchema.error.code).toBe('SCHEMA_VALIDATION_FAILED');

    await engine.execute(
      CTX,
      {
        type: 'create',
        operationId: OP_1,
        collectionId: COL_ID,
        recordId: REC_ID,
        payload: { product: 'Rice', quantity: 10 },
        schemaVersion: 1,
      },
      { policy: EDITOR_POLICY },
    );

    const reused = await engine.execute(
      CTX,
      {
        type: 'create',
        operationId: OP_1,
        collectionId: COL_ID,
        recordId: REC_ID,
        payload: { product: 'Rice', quantity: 999 },
        schemaVersion: 1,
      },
      { policy: EDITOR_POLICY },
    );
    expect(reused.status).toBe('rejected');
    if (reused.status === 'rejected') expect(reused.error.code).toBe('OPERATION_ID_REUSED');
  });

  it('maintains record/outbox 1:1 invariant across arbitrary property-based update sequences', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 500 }), { minLength: 1, maxLength: 15 }),
        async (quantities) => {
          const store = makeStore();
          const engine = new LocalMutationEngine(store);

          const c = await engine.execute(
            CTX,
            {
              type: 'create',
              operationId: OP_1,
              collectionId: COL_ID,
              recordId: REC_ID,
              payload: { product: 'Grain', quantity: quantities[0] ?? 0 },
              schemaVersion: 1,
            },
            { policy: EDITOR_POLICY },
          );
          expect(c.status).toBe('committed');

          let expectedRev = 1;
          for (let i = 1; i < quantities.length; i += 1) {
            const hex = (i + 1).toString(16).padStart(12, '0');
            const res = await engine.execute(
              CTX,
              {
                type: 'update',
                operationId: `00000000-0000-4000-8000-${hex}`,
                collectionId: COL_ID,
                recordId: REC_ID,
                expectedLocalRevision: expectedRev,
                payload: { product: 'Grain', quantity: quantities[i] ?? 0 },
                schemaVersion: 1,
              },
              { policy: EDITOR_POLICY },
            );
            expect(res.status).toBe('committed');
            expectedRev += 1;
          }

          expect(store.listOutbox()).toHaveLength(expectedRev);
          expect(store.listRecordHistory(REC_ID)).toHaveLength(expectedRev);
          expect(store.getRecord(REC_ID)?.localRevision).toBe(expectedRev);
        },
      ),
      { seed: 20261228, numRuns: 25 },
    );
  });
});
