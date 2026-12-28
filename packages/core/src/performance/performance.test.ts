import { describe, expect, it } from 'vitest';
import { AdaptiveBatchController, calculateSequentialBatchModel } from './adaptive-batcher.js';
import { BoundedLruCache } from './bounded-cache.js';
import { comparePerformanceBaselines } from './budgets.js';

describe('Phase 37 — Performance Core (LRU Cache, Adaptive Batching, Budgets)', () => {
  it('enforces LRU entry bounds, byte bounds, TTL freshness, and tenant scope isolation', () => {
    let now = 1_000;
    const cache = new BoundedLruCache<string>({
      maxEntries: 2,
      maxBytes: 100,
      ttlMs: 50,
      staleWindowMs: 50,
      clock: () => now,
    });

    const scopeA = { accountId: 'acct-a', workspaceId: 'ws-1', projectId: 'proj-1' };
    const scopeB = { accountId: 'acct-b', workspaceId: 'ws-1', projectId: 'proj-1' };

    expect(cache.set(scopeA, 'k1', 'val-a', 40)).toBe(true);
    // Tenant B cannot read Tenant A's entry even with the exact same raw key.
    expect(cache.get(scopeB, 'k1')).toBeUndefined();

    // Oversized item is rejected without evicting existing entries.
    expect(cache.set(scopeA, 'huge', 'x', 200)).toBe(false);
    expect(cache.get(scopeA, 'k1')).toBe('val-a');

    // Fill to maxEntries, touch k1, then insert k3 -> k2 must be evicted.
    cache.set(scopeA, 'k2', 'val-2', 40);
    expect(cache.getWithFreshness(scopeA, 'k1').freshness).toBe('fresh');
    cache.set(scopeA, 'k3', 'val-3', 40);
    expect(cache.get(scopeA, 'k2')).toBeUndefined();
    expect(cache.get(scopeA, 'k1')).toBe('val-a');

    // TTL freshness progression: fresh -> stale -> expired.
    now = 1_060;
    expect(cache.getWithFreshness(scopeA, 'k1').freshness).toBe('stale');
    now = 1_120;
    expect(cache.getWithFreshness(scopeA, 'k1').freshness).toBe('expired');

    // Scope invalidation removes only target tenant entries.
    cache.set(scopeA, 'a', '1', 10);
    cache.set(scopeB, 'b', '2', 10);
    expect(cache.invalidateByScope(scopeA)).toBe(1);
    expect(cache.get(scopeB, 'b')).toBe('2');

    const metrics = cache.getMetrics();
    expect(metrics.evictions).toBeGreaterThanOrEqual(1);
    expect(metrics.bytes).toBe(10);
  });

  it('adjusts adaptive batch size with hysteresis and ignores auth/validation errors', () => {
    const controller = new AdaptiveBatchController({
      minBatchSize: 2,
      maxBatchSize: 40,
      initialBatchSize: 10,
      maxPayloadBytes: 1_000,
      targetLatencyMs: 200,
      ewmaAlpha: 0.5,
      increaseStreakRequired: 2,
      additiveStep: 5,
      backoffFactor: 0.5,
    });

    // Two fast successes trigger additive increase (+5).
    controller.record({ outcome: 'success', latencyMs: 100, batchSize: 10, payloadBytes: 200 });
    expect(controller.getSnapshot().currentBatchSize).toBe(10);
    controller.record({ outcome: 'success', latencyMs: 100, batchSize: 10, payloadBytes: 200 });
    expect(controller.getSnapshot().currentBatchSize).toBe(15);

    // Auth and validation errors do NOT shrink batch size.
    controller.record({
      outcome: 'authorization_error',
      latencyMs: 50,
      batchSize: 15,
      payloadBytes: 200,
    });
    controller.record({
      outcome: 'validation_error',
      latencyMs: 50,
      batchSize: 15,
      payloadBytes: 200,
    });
    expect(controller.getSnapshot().currentBatchSize).toBe(15);
    expect(controller.getSnapshot().ignoredNonCongestionErrors).toBe(2);

    // Congestion cuts batch size multiplicatively.
    controller.record({ outcome: 'timeout', latencyMs: 500, batchSize: 15, payloadBytes: 200 });
    expect(controller.getSnapshot().currentBatchSize).toBe(7);

    // Byte cap limits recommended batch count safely.
    expect(controller.recommendBatchCount(20, 400)).toBe(2);
  });

  it('computes exact sequential batching model metrics (1,000 ops / batch 50)', () => {
    const result = calculateSequentialBatchModel({
      pendingOperations: 1_000,
      operationsPerBatch: 50,
      fixedRequestOverheadMs: 100,
      processingPerOperationMs: 2,
    });
    expect(result.individualRequests).toBe(1_000);
    expect(result.batchedRequests).toBe(20);
    expect(result.individualTotalMs).toBe(102_000);
    expect(result.batchedTotalMs).toBe(4_000);
    expect(result.speedupFactor).toBe(25.5);
    expect(result.timeReductionPercent).toBe(96.1);
    expect(result.requestsAvoided).toBe(980);
  });

  it('handles zero-denominator baselines safely and classifies warning/fail regressions', () => {
    const zero = comparePerformanceBaselines({
      metricName: 'empty',
      baselineValue: 0,
      candidateValue: 10,
      lowerIsBetter: true,
    });
    expect(zero.status).toBe('unavailable');
    expect(zero.relativeDeltaPercent).toBeNull();

    expect(
      comparePerformanceBaselines({
        metricName: 'lat',
        baselineValue: 100,
        candidateValue: 106,
        lowerIsBetter: true,
      }).status,
    ).toBe('warning');

    expect(
      comparePerformanceBaselines({
        metricName: 'lat',
        baselineValue: 100,
        candidateValue: 120,
        lowerIsBetter: true,
      }).status,
    ).toBe('fail');

    expect(
      comparePerformanceBaselines({
        metricName: 'lat',
        baselineValue: 100,
        candidateValue: 70,
        lowerIsBetter: true,
      }).status,
    ).toBe('pass');
  });
});
