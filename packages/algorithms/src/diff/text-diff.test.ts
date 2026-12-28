import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeLineDiff, reconstructTargetText } from './text-diff.js';

describe('Bounded Myers line-level text diff (Phase 26)', () => {
  it('computes exact line hunks with 1-indexed positions and reconstructs target', () => {
    const diff = computeLineDiff('alpha\nbeta\ngamma', 'alpha\nBETA\ngamma\ndelta');
    expect(diff.truncated).toBe(false);
    expect(diff.addedCount).toBe(2);
    expect(diff.removedCount).toBe(1);
    expect(diff.equalCount).toBe(2);
    expect(reconstructTargetText(diff)).toBe('alpha\nBETA\ngamma\ndelta');
  });

  it('truncates honestly when exceeding maxLines or maxEditDistance', () => {
    const big = Array.from({ length: 20 }, (_, i) => `line-${i}`).join('\n');
    const bounded = computeLineDiff(big, 'other', { maxLines: 5 });
    expect(bounded.truncated).toBe(true);
    expect(bounded.truncationReason).toMatch(/maxLines/);

    const far = computeLineDiff('a\nb\nc\nd', 'w\nx\ny\nz', { maxEditDistance: 2 });
    expect(far.truncated).toBe(true);
    expect(far.truncationReason).toMatch(/maxEditDistance/);
  });

  it('property-based: non-truncated diff always reconstructs target text identically', () => {
    const lineArb = fc.constantFrom('a', 'b', 'c', 'd', 'e', '');
    fc.assert(
      fc.property(
        fc.array(lineArb, { minLength: 0, maxLength: 15 }),
        fc.array(lineArb, { minLength: 0, maxLength: 15 }),
        (oldLines, newLines) => {
          const oldText = oldLines.join('\n');
          const newText = newLines.join('\n');
          const diff = computeLineDiff(oldText, newText);
          expect(diff.truncated).toBe(false);
          expect(reconstructTargetText(diff)).toBe(newText);
        },
      ),
      { numRuns: 60 },
    );
  });
});
