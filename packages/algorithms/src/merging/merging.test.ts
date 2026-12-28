import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { deepStructuralEqual, mergeQuantityAdjustments, mergeThreeWay } from '../index.js';

describe('Three-Way Structural Merge (Phase 18)', () => {
  it('merges disjoint nested edits, handles equivalent changes, flags overlaps & refuses missing base', () => {
    const base = { name: 'Laptop', price: 45000, meta: { tag: 'std', note: null } };
    const local = { name: 'Gaming Laptop', price: 45000, meta: { tag: 'gaming', note: null } };
    const remote = { name: 'Laptop', price: 42000, meta: { tag: 'std', note: 'sale' } };

    const res = mergeThreeWay(base, local, remote);
    expect(res.fullyMerged).toBe(true);
    expect(res.requiresValidation).toBe(true);
    expect(res.proposedPayload).toEqual({
      name: 'Gaming Laptop',
      price: 42000,
      meta: { tag: 'gaming', note: 'sale' },
    });

    // Missing base MUST fail safely
    const noBase = mergeThreeWay(null, local, remote);
    expect(noBase.baseAvailable).toBe(false);
    expect(noBase.proposedPayload).toBeNull();
    expect(noBase.fullyMerged).toBe(false);

    // Same-field overlap remains unresolved
    const overlap = mergeThreeWay(base, { ...base, price: 40000 }, { ...base, price: 39000 });
    expect(overlap.fullyMerged).toBe(false);
    expect(overlap.unresolvedPaths).toEqual(['/price']);
  });

  it('property-based: never mutates inputs and preserves unchanged fields', () => {
    const arb = fc.record({
      a: fc.integer({ min: 0, max: 100 }),
      b: fc.string({ maxLength: 10 }),
      c: fc.option(fc.boolean(), { nil: null }),
    });
    fc.assert(
      fc.property(arb, arb, arb, (base, local, remote) => {
        const baseCopy = { ...base };
        const localCopy = { ...local };
        const remoteCopy = { ...remote };
        const res = mergeThreeWay(base, local, remote);
        expect(deepStructuralEqual(base, baseCopy)).toBe(true);
        expect(deepStructuralEqual(local, localCopy)).toBe(true);
        expect(deepStructuralEqual(remote, remoteCopy)).toBe(true);
        if (res.fullyMerged && res.proposedPayload) {
          if (base.a === local.a && base.a === remote.a) {
            expect(res.proposedPayload['a']).toBe(base.a);
          }
        }
      }),
      { seed: 20261228, numRuns: 100 },
    );
  });
});

describe('Operation-Based Quantity Merge (Phase 18)', () => {
  it('applies -10 and -20 to 100 -> 70, excludes already-applied & duplicate ops, rejects negative', () => {
    const combined = mergeQuantityAdjustments({
      currentQuantity: 100,
      expectedIncarnation: 'inc-1',
      operations: [
        { operationId: 'op-a', recordIncarnation: 'inc-1', delta: -10 },
        { operationId: 'op-b', recordIncarnation: 'inc-1', delta: -20 },
        { operationId: 'op-a', recordIncarnation: 'inc-1', delta: -10 }, // duplicate in batch
      ],
    });
    expect(combined.ok).toBe(true);
    expect(combined.proposedQuantity).toBe(70);
    expect(combined.skippedDuplicateIds).toEqual(['op-a']);

    // If op-b was already applied (current = 80), apply only -10 -> 70 (never 50!)
    const partial = mergeQuantityAdjustments({
      currentQuantity: 80,
      expectedIncarnation: 'inc-1',
      operations: [
        { operationId: 'op-a', recordIncarnation: 'inc-1', delta: -10 },
        { operationId: 'op-b', recordIncarnation: 'inc-1', delta: -20 },
      ],
      alreadyAppliedIds: new Set(['op-b']),
    });
    expect(partial.ok).toBe(true);
    expect(partial.proposedQuantity).toBe(70);
    expect(partial.skippedAlreadyAppliedIds).toEqual(['op-b']);

    // Negative inventory violation (-70 and -50 on 100)
    const violated = mergeQuantityAdjustments({
      currentQuantity: 100,
      expectedIncarnation: 'inc-1',
      operations: [
        { operationId: 'op-70', recordIncarnation: 'inc-1', delta: -70 },
        { operationId: 'op-50', recordIncarnation: 'inc-1', delta: -50 },
      ],
    });
    expect(violated.ok).toBe(false);
    expect(violated.errorCode).toBe('NEGATIVE_INVENTORY_VIOLATION');
  });
});
