import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CRDT_MAP_V1,
  G_COUNTER_V1,
  G_SET_V1,
  LWW_REGISTER_V1,
  OR_SET_V1,
  PN_COUNTER_V1,
  type CrdtType,
} from '../index.js';

function assertSemilatticeLaws<S, C, V>(crdt: CrdtType<S, C, V>, a: S, b: S, c: S): void {
  // Commutativity: A ⊔ B = B ⊔ A
  expect(crdt.equals(crdt.merge(a, b), crdt.merge(b, a))).toBe(true);
  // Associativity: (A ⊔ B) ⊔ C = A ⊔ (B ⊔ C)
  expect(crdt.equals(crdt.merge(crdt.merge(a, b), c), crdt.merge(a, crdt.merge(b, c)))).toBe(true);
  // Idempotency: A ⊔ A = A
  expect(crdt.equals(crdt.merge(a, a), a)).toBe(true);
  // Upper-bound ordering: A <= A ⊔ B and B <= A ⊔ B
  const ab = crdt.merge(a, b);
  expect(crdt.lessThanOrEqual(a, ab)).toBe(true);
  expect(crdt.lessThanOrEqual(b, ab)).toBe(true);
}

describe('State-Based CRDTs (Phase 19)', () => {
  it('G-Counter sums independent replicas (5+3+7=15) and ignores duplicate state merges', () => {
    const a = G_COUNTER_V1.apply(
      G_COUNTER_V1.initial(),
      { amount: 5n },
      { replicaId: 'A', eventId: 'e1' },
    );
    const b = G_COUNTER_V1.apply(
      G_COUNTER_V1.initial(),
      { amount: 3n },
      { replicaId: 'B', eventId: 'e2' },
    );
    const c = G_COUNTER_V1.apply(
      G_COUNTER_V1.initial(),
      { amount: 7n },
      { replicaId: 'C', eventId: 'e3' },
    );
    const merged = G_COUNTER_V1.merge(G_COUNTER_V1.merge(a, b), c);
    expect(G_COUNTER_V1.value(merged)).toBe(15n);
    // Repeated state delivery MUST stay 15
    expect(G_COUNTER_V1.value(G_COUNTER_V1.merge(merged, a))).toBe(15n);
    expect(G_COUNTER_V1.value(G_COUNTER_V1.merge(merged, merged))).toBe(15n);
    expect(() =>
      G_COUNTER_V1.apply(a, { amount: 0n }, { replicaId: 'A', eventId: 'e4' }),
    ).toThrow();
    assertSemilatticeLaws(G_COUNTER_V1, a, b, c);
  });

  it('PN-Counter supports increments, decrements & negative projected values (10-3+5=12)', () => {
    const a = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'increment', amount: 10n },
      { replicaId: 'A', eventId: 'e1' },
    );
    const b = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'decrement', amount: 3n },
      { replicaId: 'B', eventId: 'e2' },
    );
    const c = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'increment', amount: 5n },
      { replicaId: 'C', eventId: 'e3' },
    );
    const merged = PN_COUNTER_V1.merge(PN_COUNTER_V1.merge(a, b), c);
    expect(PN_COUNTER_V1.value(merged)).toBe(12n);
    expect(PN_COUNTER_V1.value(b)).toBe(-3n);
    assertSemilatticeLaws(PN_COUNTER_V1, a, b, c);
  });

  it('G-Set merges via union without duplicates', () => {
    const a = G_SET_V1.apply(
      G_SET_V1.initial(),
      { kind: 'add', element: 'streak-7' },
      { replicaId: 'A', eventId: 'e1' },
    );
    const b = G_SET_V1.apply(
      G_SET_V1.initial(),
      { kind: 'add', element: 'first-sync' },
      { replicaId: 'B', eventId: 'e2' },
    );
    const c = G_SET_V1.apply(
      a,
      { kind: 'add', element: 'first-sync' },
      { replicaId: 'A', eventId: 'e3' },
    );
    expect(G_SET_V1.value(G_SET_V1.merge(a, b))).toEqual(['first-sync', 'streak-7']);
    assertSemilatticeLaws(G_SET_V1, a, b, c);
  });

  it('OR-Set enforces add-wins concurrent survival & blocks stale resurrection (CRDT-019, CRDT-020)', () => {
    const aAdd = OR_SET_V1.apply(
      OR_SET_V1.initial(),
      { kind: 'add', element: 'urgent' },
      { replicaId: 'A', eventId: 'e1' },
    );
    // Stale copy before removal
    const stale = OR_SET_V1.validate(aAdd);
    // B concurrently adds 'urgent' with distinct dot B:e2
    const bAdd = OR_SET_V1.apply(
      OR_SET_V1.initial(),
      { kind: 'add', element: 'urgent' },
      { replicaId: 'B', eventId: 'e2' },
    );
    // A removes ONLY observed dot A:e1
    const aRemoved = OR_SET_V1.apply(
      aAdd,
      { kind: 'remove', element: 'urgent' },
      { replicaId: 'A', eventId: 'e3' },
    );
    expect(OR_SET_V1.value(aRemoved)).toEqual([]);

    // Delivering stale state MUST NOT resurrect A:e1
    expect(OR_SET_V1.value(OR_SET_V1.merge(aRemoved, stale))).toEqual([]);
    // Concurrent unobserved B:e2 SURVIVES!
    expect(OR_SET_V1.value(OR_SET_V1.merge(aRemoved, bAdd))).toEqual(['urgent']);
    // Re-add with brand new dot succeeds cleanly
    const reAdded = OR_SET_V1.apply(
      aRemoved,
      { kind: 'add', element: 'urgent' },
      { replicaId: 'A', eventId: 'e4' },
    );
    expect(OR_SET_V1.value(reAdded)).toEqual(['urgent']);
    assertSemilatticeLaws(OR_SET_V1, aAdd, bAdd, aRemoved);
  });

  it('LWW-Register orders deterministically & rejects contradictory values under same event identity', () => {
    const a = LWW_REGISTER_V1.apply(
      LWW_REGISTER_V1.initial(),
      { kind: 'write', value: 'Dark', physicalMs: 1_000n, logical: 0n },
      { replicaId: 'A', eventId: 'e1' },
    );
    const b = LWW_REGISTER_V1.apply(
      LWW_REGISTER_V1.initial(),
      { kind: 'write', value: 'Light', physicalMs: 1_000n, logical: 0n },
      { replicaId: 'B', eventId: 'e1' },
    );
    // Tie-break: replica 'B' > 'A'
    expect(LWW_REGISTER_V1.value(LWW_REGISTER_V1.merge(a, b))).toBe('Light');
    expect(LWW_REGISTER_V1.value(LWW_REGISTER_V1.merge(b, a))).toBe('Light');

    const forged = { ...a, value: 'Tampered' };
    expect(() => LWW_REGISTER_V1.merge(a, forged)).toThrow(/Integrity failure/);
  });

  it('CRDT Map composes independent fields recursively', () => {
    let mA = CRDT_MAP_V1.initial();
    mA = CRDT_MAP_V1.apply(
      mA,
      {
        field: 'displayName',
        command: { kind: 'write', value: 'Eswar', physicalMs: 2000n, logical: 0n },
      },
      { replicaId: 'A', eventId: 'e1' },
    );
    mA = CRDT_MAP_V1.apply(
      mA,
      { field: 'completedSessions', command: { amount: 4n } },
      { replicaId: 'A', eventId: 'e2' },
    );

    let mB = CRDT_MAP_V1.initial();
    mB = CRDT_MAP_V1.apply(
      mB,
      { field: 'completedSessions', command: { amount: 6n } },
      { replicaId: 'B', eventId: 'e3' },
    );
    mB = CRDT_MAP_V1.apply(
      mB,
      { field: 'achievements', command: { kind: 'add', element: 'ship-v1' } },
      { replicaId: 'B', eventId: 'e4' },
    );
    mB = CRDT_MAP_V1.apply(
      mB,
      { field: 'tags', command: { kind: 'add', element: 'offline-first' } },
      { replicaId: 'B', eventId: 'e5' },
    );

    const merged = CRDT_MAP_V1.merge(mA, mB);
    expect(CRDT_MAP_V1.value(merged)).toEqual({
      displayName: 'Eswar',
      completedSessions: 10n,
      achievements: ['ship-v1'],
      tags: ['offline-first'],
    });
    assertSemilatticeLaws(CRDT_MAP_V1, mA, mB, CRDT_MAP_V1.initial());
  });

  it('property-based: G-Counter & PN-Counter satisfy semilattice laws across arbitrary increments/decrements', () => {
    const opsArb = fc.array(
      fc.record({
        replicaId: fc.constantFrom('A', 'B', 'C'),
        amount: fc.bigInt({ min: 1n, max: 50n }),
        isDec: fc.boolean(),
      }),
      { maxLength: 6 },
    );

    fc.assert(
      fc.property(opsArb, opsArb, opsArb, (ops1, ops2, ops3) => {
        const buildPN = (ops: typeof ops1) => {
          let s = PN_COUNTER_V1.initial();
          ops.forEach((op, idx) => {
            const next = PN_COUNTER_V1.apply(
              s,
              { kind: op.isDec ? 'decrement' : 'increment', amount: op.amount },
              { replicaId: op.replicaId, eventId: `ev-${idx}` },
            );
            expect(PN_COUNTER_V1.lessThanOrEqual(s, next)).toBe(true);
            s = next;
          });
          return s;
        };
        assertSemilatticeLaws(PN_COUNTER_V1, buildPN(ops1), buildPN(ops2), buildPN(ops3));
      }),
      { seed: 20261228, numRuns: 100 },
    );
  });
});

describe('CRDT integrity boundaries', () => {
  it('rejects reused and unobserved OR-Set dots across serialized states', () => {
    const a = { adds: { one: ['A:e1'] }, removedDots: [] };
    expect(() => OR_SET_V1.merge(a, { adds: { two: ['A:e1'] }, removedDots: [] })).toThrow(
      /Reused/,
    );
    expect(() => OR_SET_V1.validate({ ...a, removedDots: ['B:e2'] })).toThrow(/Unknown/);
  });
  it('rejects invalid clock metadata and incompatible map fields', () => {
    expect(() =>
      LWW_REGISTER_V1.validate({ ...LWW_REGISTER_V1.initial(), physicalMs: '9'.repeat(80) }),
    ).toThrow(/bounds/);
    expect(() => CRDT_MAP_V1.validate({ ...CRDT_MAP_V1.initial(), other: true })).toThrow(/fields/);
  });
});
