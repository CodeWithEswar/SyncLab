import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  computeStructuralDiff,
  computeThreeWayDiff,
  deepStructuralEqual,
  escapeJsonPointerToken,
  joinJsonPointer,
  parseJsonPointer,
  pathsOverlap,
  unescapeJsonPointerToken,
} from '../index.js';

describe('RFC 6901 Field Paths & Structural Overlap (Phase 17)', () => {
  it('escapes special characters and detects parent/child structural overlap', () => {
    const token = 'a/b~c';
    expect(unescapeJsonPointerToken(escapeJsonPointerToken(token))).toBe(token);
    const ptr = joinJsonPointer('/root', token);
    expect(ptr).toBe('/root/a~1b~0c');
    expect(parseJsonPointer(ptr)).toEqual(['root', 'a/b~c']);

    expect(pathsOverlap('/address', '/address/city')).toBe(true);
    expect(pathsOverlap('/address/city', '/address')).toBe(true);
    expect(pathsOverlap('/address', '/addressLine')).toBe(false);
    expect(() => joinJsonPointer('', '__proto__')).toThrow();
  });
});

describe('Structural & Three-Way Difference (Phase 17)', () => {
  it('distinguishes missing properties from explicit null values', () => {
    const diffs = computeStructuralDiff({ a: null }, { b: 1 });
    expect(diffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: '/a',
          changeKind: 'removed',
          beforeType: 'null',
          afterType: 'missing',
        }),
        expect.objectContaining({
          path: '/b',
          changeKind: 'added',
          beforeType: 'missing',
          afterType: 'number',
        }),
      ]),
    );
  });

  it('handles overlapping, non-overlapping, equivalent, and nested structural diffs', () => {
    const base = { name: 'Laptop', quantity: 100, price: 45000, address: { city: 'HYD' } };

    // Same-field conflict
    const overlap = computeThreeWayDiff(base, { ...base, quantity: 90 }, { ...base, quantity: 80 });
    expect(overlap.conflictingPaths).toEqual(['/quantity']);
    expect(overlap.equivalentOverlapPaths).toEqual([]);

    // Non-overlapping edits
    const disjoint = computeThreeWayDiff(
      base,
      { ...base, name: 'Pro Laptop' },
      { ...base, price: 42000 },
    );
    expect(disjoint.conflictingPaths).toEqual([]);
    expect(disjoint.nonOverlappingLocalPaths).toEqual(['/name']);
    expect(disjoint.nonOverlappingRemotePaths).toEqual(['/price']);

    // Equivalent concurrent changes
    const eq = computeThreeWayDiff(base, { ...base, price: 40000 }, { ...base, price: 40000 });
    expect(eq.conflictingPaths).toEqual([]);
    expect(eq.equivalentOverlapPaths).toEqual(['/price']);

    // Parent/child structural overlap: /address replaced with string vs /address/city modified
    const struct = computeThreeWayDiff(
      base,
      { ...base, address: 'Remote' },
      { ...base, address: { city: 'BLR' } },
    );
    expect(struct.hasStructuralOverlap).toBe(true);
    expect(struct.conflictingPaths).toEqual(['/address', '/address/city']);

    // Missing base reported explicitly
    const missing = computeThreeWayDiff(null, base, { ...base, quantity: 80 });
    expect(missing.baseAvailable).toBe(false);
  });

  it('property-based: equal inputs produce zero diffs and overlap detection is symmetric', () => {
    const objArb = fc.record({
      name: fc.string({ maxLength: 16 }),
      qty: fc.integer({ min: 0, max: 500 }),
      note: fc.option(fc.string({ maxLength: 12 }), { nil: null }),
    });

    fc.assert(
      fc.property(objArb, objArb, objArb, (base, local, remote) => {
        expect(deepStructuralEqual(base, { ...base })).toBe(true);
        expect(computeStructuralDiff(base, { ...base })).toEqual([]);

        const lr = computeThreeWayDiff(base, local, remote);
        const rl = computeThreeWayDiff(base, remote, local);
        expect(lr.conflictingPaths).toEqual(rl.conflictingPaths);
        expect(lr.equivalentOverlapPaths).toEqual(rl.equivalentOverlapPaths);
        expect(lr.hasStructuralOverlap).toBe(rl.hasStructuralOverlap);
      }),
      { seed: 20261228, numRuns: 100 },
    );
  });
});
