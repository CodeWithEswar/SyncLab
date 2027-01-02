import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BoundedMetricCollector,
  METRIC_REGISTRY,
  evaluateAlertRule,
  evaluateComponentHealth,
  evaluateEventBasedSlo,
} from './engine.js';

describe('Phase 29 — Observability, Cardinality Guard, Alerts, Health & SLO Engine', () => {
  it('enforces bounded cardinality (Scenario K) and returns null for missing metrics (OBS-002)', () => {
    expect(METRIC_REGISTRY.length).toBeGreaterThanOrEqual(6);
    const collector = new BoundedMetricCollector();
    expect(collector.getCounter('synclab.operations.created')).toBeNull();

    collector.increment('synclab.operations.created', 1, {
      component: 'mutation',
      operation_id: 'op_secret_high_cardinality',
      email: 'user@example.test',
    });
    expect(collector.getRejectedDimensionCount()).toBe(2);
    expect(collector.getCounter('synclab.operations.created', { component: 'mutation' })).toBe(1);

    collector.setGauge('synclab.queue.pending', 7);
    collector.setGauge('synclab.queue.pending', 3);
    expect(collector.getGauge('synclab.queue.pending')).toBe(3);

    const snap = collector.snapshot();
    expect(snap.rejectedDimensions).toBe(2);
    expect(snap.counters['synclab.operations.created{component=mutation}']).toBe(1);
    expect(snap.gauges['synclab.queue.pending']).toBe(3);
    expect(snap.droppedSeries).toBe(0);
    expect(snap.seriesCount).toBe(2);

    const capped = new BoundedMetricCollector({ maxSeries: 1 });
    capped.increment('synclab.operations.created', 1);
    capped.increment('synclab.sync.push.attempts', 1);
    expect(capped.getDroppedSeriesCount()).toBe(1);
    expect(capped.getCounter('synclab.sync.push.attempts')).toBeNull();
  });

  it('expires stale component health (Scenario L) and preserves firing alerts on no-data (Scenario M)', () => {
    expect(
      evaluateComponentHealth(
        {
          component: 'sqlite-worker',
          rawStatus: 'healthy',
          observedAtMs: 1_000,
          freshnessTtlMs: 5_000,
          evidenceSource: 'heartbeat',
          reason: 'ok',
        },
        10_000,
      ),
    ).toBe('stale');

    const rule = {
      ruleId: 'r-queue',
      metricName: 'synclab.queue.pending',
      op: 'gt' as const,
      threshold: 100,
      minSamples: 1,
      severity: 'warning' as const,
    };
    expect(evaluateAlertRule(rule, { value: 150, sampleCount: 1 })).toBe('firing');
    expect(
      evaluateAlertRule(
        rule,
        { value: 150, sampleCount: 1 },
        { previousState: 'firing', acknowledged: true },
      ),
    ).toBe('acknowledged');
    expect(
      evaluateAlertRule(rule, { value: null, sampleCount: 0 }, { previousState: 'firing' }),
    ).toBe('firing');
    expect(
      evaluateAlertRule(rule, { value: 20, sampleCount: 1 }, { previousState: 'firing' }),
    ).toBe('resolved');
  });

  it('calculates exact event-based SLO & error budgets (10,000 / 25 / 99.5% -> 99.750%, 50%, 25 left)', () => {
    const res = evaluateEventBasedSlo({
      eligibleEvents: 10_000,
      badEvents: 25,
      targetRatio: 0.995,
    });
    expect(res.status).toBe('satisfied');
    expect(res.observedSuccessRate).toBeCloseTo(0.9975, 6);
    expect(res.allowedBadEvents).toBeCloseTo(50, 6);
    expect(res.consumedBudgetRatio).toBeCloseTo(0.5, 6);
    expect(res.remainingBadEvents).toBeCloseTo(25, 6);

    const zero = evaluateEventBasedSlo({ eligibleEvents: 0, badEvents: 0, targetRatio: 0.995 });
    expect(zero.status).toBe('insufficient_data');

    const exhausted = evaluateEventBasedSlo({
      eligibleEvents: 1_000,
      badEvents: 20,
      targetRatio: 0.995,
    });
    expect(exhausted.status).toBe('exhausted');
    expect(exhausted.remainingBadEvents).toBeLessThan(0); // never clamped!
  });

  it('property-based: counter increments remain strictly nonnegative & missing data yields null', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 50 }), { minLength: 1, maxLength: 30 }),
        (vals) => {
          const c = new BoundedMetricCollector();
          for (const v of vals) c.increment('synclab.operations.created', v);
          expect(c.getCounter('synclab.operations.created')).toBe(vals.reduce((s, v) => s + v, 0));
          expect(c.getCounter('synclab.never.recorded')).toBeNull();
        },
      ),
      { numRuns: 40 },
    );
  });
});
