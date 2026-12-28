import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FixedHistogram,
  WelfordAccumulator,
  estimateHistogramPercentile,
  mergeHistograms,
  parseW3CTraceParent,
} from './metrics.js';

describe('Streaming statistics, fixed histograms & W3C traceparent (Phase 29)', () => {
  it('computes online mean/variance via Welford and handles empty missing data honestly', () => {
    const empty = new WelfordAccumulator();
    expect(empty.snapshot().mean).toBeNull();

    const acc = new WelfordAccumulator();
    for (const v of [10, 20, 30, 40]) acc.push(v);
    const snap = acc.snapshot();
    expect(snap.count).toBe(4);
    expect(snap.mean).toBe(25);
    expect(snap.min).toBe(10);
    expect(snap.max).toBe(40);
    expect(snap.variance).toBeCloseTo(166.6667, 3);
  });

  it('merges compatible histograms exactly and validates W3C traceparent', () => {
    const h1 = new FixedHistogram([10, 50, 100]);
    const h2 = new FixedHistogram([10, 50, 100]);
    h1.observe(5);
    h1.observe(40);
    h2.observe(90);
    const merged = mergeHistograms(h1.snapshot(), h2.snapshot());
    expect(merged.totalCount).toBe(3);
    expect(merged.sum).toBe(135);
    expect(estimateHistogramPercentile(merged, 0.95)).toBe(100);
    expect(estimateHistogramPercentile(new FixedHistogram([10]).snapshot(), 0.5)).toBeNull();

    const tp = parseW3CTraceParent('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01');
    expect(tp?.sampled).toBe(true);
    expect(
      parseW3CTraceParent('00-00000000000000000000000000000000-00f067aa0ba902b7-01'),
    ).toBeNull();
    expect(parseW3CTraceParent('bad-header')).toBeNull();
  });

  it('property-based: merging compatible histograms always preserves total count & sum', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 2000 }), { minLength: 0, maxLength: 50 }),
        fc.array(fc.integer({ min: 0, max: 2000 }), { minLength: 0, maxLength: 50 }),
        (xs, ys) => {
          const a = new FixedHistogram([10, 100, 1000]);
          const b = new FixedHistogram([10, 100, 1000]);
          for (const x of xs) a.observe(x);
          for (const y of ys) b.observe(y);
          const merged = mergeHistograms(a.snapshot(), b.snapshot());
          expect(merged.totalCount).toBe(xs.length + ys.length);
          expect(merged.sum).toBe(xs.reduce((s, v) => s + v, 0) + ys.reduce((s, v) => s + v, 0));
        },
      ),
      { numRuns: 50 },
    );
  });
});
