import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CausalGraph,
  DEFAULT_CLOCK_BOUNDS,
  HlcClockAnomalyError,
  compareHlcTimestamps,
  compareLamportDisplayOrder,
  compareVectorClocks,
  compareVectorClocksDetailed,
  createLamportClock,
  createVectorClock,
  deserializeCausalClockV1,
  deserializeVectorClock,
  incrementVectorClock,
  mergeVectorClocks,
  observeHlc,
  observeLamport,
  observeVectorClock,
  serializeCausalClockV1,
  tickHlc,
  tickLamport,
} from '../index.js';

describe('Lamport Clocks (Phase 16)', () => {
  it('enforces local tick and max(local, remote) + 1 receive semantics', () => {
    const c = createLamportClock(0n);
    expect(c.tick()).toBe(1n);
    expect(c.tick()).toBe(2n);
    expect(c.observe(10n)).toBe(11n);
    expect(c.observe(3n)).toBe(12n);
    expect(tickLamport(5n).next).toBe(6n);
    expect(observeLamport(5n, 5n).next).toBe(6n);
    expect(
      compareLamportDisplayOrder({ counter: 5n, replicaId: 'a' }, { counter: 5n, replicaId: 'b' }),
    ).toBe(-1);
  });

  it('rejects negative and overflowing counters (CLK-015)', () => {
    expect(() => tickLamport(-1n)).toThrow();
    expect(() => tickLamport(DEFAULT_CLOCK_BOUNDS.maxCounter)).toThrow();
  });
});

describe('Vector Clocks & Golden Fixtures (Phase 16)', () => {
  it('matches version-controlled golden comparison fixtures', () => {
    const vc = (a: bigint, b: bigint, c: bigint) =>
      createVectorClock({ replicaA: a, replicaB: b, replicaC: c });

    // A = [2,0,0], B = [3,1,0] -> before
    expect(compareVectorClocks(vc(2n, 0n, 0n), vc(3n, 1n, 0n))).toBe('before');
    // A = [2,0,0], B = [0,3,0] -> concurrent
    expect(compareVectorClocks(vc(2n, 0n, 0n), vc(0n, 3n, 0n))).toBe('concurrent');
    // A = [2,3,1], B = [2,3,1] -> equal
    expect(compareVectorClocks(vc(2n, 3n, 1n), vc(2n, 3n, 1n))).toBe('equal');
    // A = [4,3,1], B = [2,3,1] -> after
    expect(compareVectorClocks(vc(4n, 3n, 1n), vc(2n, 3n, 1n))).toBe('after');

    const detailed = compareVectorClocksDetailed(vc(2n, 0n, 1n), vc(0n, 3n, 1n));
    expect(detailed.relationship).toBe('concurrent');
    expect(detailed.merged.get('replicaA')).toBe(2n);
    expect(detailed.merged.get('replicaB')).toBe(3n);
    expect(detailed.merged.get('replicaC')).toBe(1n);
  });

  it('merges and observes causal histories cleanly while blocking dangerous keys', () => {
    const a = createVectorClock({ a: 2n, b: 1n });
    const b = createVectorClock({ a: 1n, b: 3n });
    const merged = mergeVectorClocks(a, b);
    expect(merged.get('a')).toBe(2n);
    expect(merged.get('b')).toBe(3n);

    const received = observeVectorClock(a, b, 'a');
    expect(received.get('a')).toBe(3n);
    expect(received.get('b')).toBe(3n);

    expect(() => deserializeVectorClock(JSON.parse('{"__proto__":"1"}'))).toThrow();
    expect(() => deserializeVectorClock({ a: '-5' })).toThrow();
    expect(() => deserializeVectorClock({ a: '1.5' })).toThrow();
  });

  it('property-based: merge commutativity, associativity, idempotence, monotonicity & round-trip', () => {
    const vecArb = fc
      .record({
        a: fc.bigInt({ min: 0n, max: 1_000n }),
        b: fc.bigInt({ min: 0n, max: 1_000n }),
        c: fc.bigInt({ min: 0n, max: 1_000n }),
      })
      .map((r) => createVectorClock(r));

    fc.assert(
      fc.property(vecArb, vecArb, vecArb, (x, y, z) => {
        // Commutative
        expect(compareVectorClocks(mergeVectorClocks(x, y), mergeVectorClocks(y, x))).toBe('equal');
        // Associative
        expect(
          compareVectorClocks(
            mergeVectorClocks(mergeVectorClocks(x, y), z),
            mergeVectorClocks(x, mergeVectorClocks(y, z)),
          ),
        ).toBe('equal');
        // Idempotent
        expect(compareVectorClocks(mergeVectorClocks(x, x), x)).toBe('equal');
        // Monotonic
        const rel = compareVectorClocks(x, mergeVectorClocks(x, y));
        expect(rel === 'before' || rel === 'equal').toBe(true);
        // Comparison symmetry
        const ab = compareVectorClocks(x, y);
        const ba = compareVectorClocks(y, x);
        if (ab === 'before') expect(ba).toBe('after');
        if (ab === 'after') expect(ba).toBe('before');
        if (ab === 'equal') expect(ba).toBe('equal');
        if (ab === 'concurrent') expect(ba).toBe('concurrent');
        // Serialization round-trip preserves bigint precision
        const serialized = serializeCausalClockV1({
          lamport: 9_007_199_254_740_993n,
          vector: incrementVectorClock(x, 'a'),
          hlc: { physical: 1_798_400_000_000n, logical: 7n },
        });
        const decoded = deserializeCausalClockV1(serialized);
        expect(decoded.lamport).toBe(9_007_199_254_740_993n);
        expect(compareVectorClocks(decoded.vector, incrementVectorClock(x, 'a'))).toBe('equal');
      }),
      { seed: 20261228, numRuns: 100 },
    );
  });
});

describe('Hybrid Logical Clocks (Phase 16)', () => {
  it('handles physical advance, unchanged clock, backward regression, and future skew limit', () => {
    const t0 = { physical: 1_000n, logical: 0n };
    const t1 = tickHlc(t0, 2_000n);
    expect(t1.next).toEqual({ physical: 2_000n, logical: 0n });
    expect(t1.rule).toBe('physical_advanced_reset_logical');

    // Backward physical clock regression (CLK-019)
    const t2 = tickHlc(t1.next, 1_500n);
    expect(t2.next).toEqual({ physical: 2_000n, logical: 1n });
    expect(t2.physicalClockRegressed).toBe(true);
    expect(compareHlcTimestamps(t1.next, t2.next)).toBe(-1);

    // Remote equal physical merges max logical + 1
    const t3 = observeHlc(t2.next, { physical: 2_000n, logical: 5n }, 1_800n);
    expect(t3.next).toEqual({ physical: 2_000n, logical: 6n });
    expect(t3.rule).toBe('equal_all_max_logical_plus_one');

    // Future skew limit enforced (CLK-020)
    expect(() => observeHlc(t3.next, { physical: 5_000_000n, logical: 0n }, 2_000n)).toThrow(
      HlcClockAnomalyError,
    );
  });
});

describe('CausalGraph (Phase 16)', () => {
  it('computes ancestors, descendants, topological sort, and detects cycles', () => {
    const g = new CausalGraph();
    g.addNode({ id: 'e1', replicaId: 'a', label: 'A1', lamport: '1', vector: { a: '1' } });
    g.addNode({ id: 'e2', replicaId: 'a', label: 'A2', lamport: '2', vector: { a: '2' } });
    g.addNode({ id: 'e3', replicaId: 'b', label: 'B1', lamport: '3', vector: { a: '2', b: '1' } });
    g.addEdge({ from: 'e1', to: 'e2', kind: 'local_sequence', observed: true });
    g.addEdge({ from: 'e2', to: 'e3', kind: 'message_delivery', observed: true });

    expect(g.getAncestors('e3')).toEqual(['e1', 'e2']);
    expect(g.getDescendants('e1')).toEqual(['e2', 'e3']);
    expect(g.sortTopologically().hasCycle).toBe(false);

    g.addEdge({ from: 'e3', to: 'e1', kind: 'explicit_dependency', observed: true });
    expect(g.sortTopologically().hasCycle).toBe(true);
  });
});
