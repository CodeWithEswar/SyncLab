import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RETRY_POLICY,
  TokenBucketBudget,
  computeJitteredDelay,
  createSeededRng,
} from '@synclab/algorithms';
import {
  CircuitBreaker,
  DEFAULT_CIRCUIT_POLICY,
  RetryDecisionEngine,
  classifyStructuredErrorCode,
  computeFairPriority,
} from '../../index.js';

describe('Retry classifier, circuit breaker, budgets & storm simulation (Phase 14)', () => {
  it('handles full circuit-breaker lifecycle and ignores non-service validation failures', () => {
    let nowMs = 10_000;
    const clock = { now: () => nowMs, monotonicNow: () => nowMs };
    const cb = new CircuitBreaker(
      'push-transport',
      { ...DEFAULT_CIRCUIT_POLICY, failureThreshold: 3, openDurationMs: 5000, successThreshold: 2 },
      clock,
    );

    expect(cb.getSnapshot().state).toBe('closed');
    // Validation errors never trip circuit (`RET-015`)
    expect(classifyStructuredErrorCode('VALIDATION_ERROR').recordsCircuitFailure).toBe(false);
    expect(classifyStructuredErrorCode('REVISION_CONFLICT').recordsCircuitFailure).toBe(false);

    cb.recordFailure(false, 'HTTP_503');
    cb.recordFailure(false, 'HTTP_503');
    expect(cb.getSnapshot().state).toBe('closed');
    cb.recordFailure(false, 'HTTP_503');
    expect(cb.getSnapshot().state).toBe('open');

    // Blocked while open
    expect(cb.canExecute().allowed).toBe(false);

    // Cooldown expires -> single bounded half_open probe allowed (`RET-016`)
    nowMs = 16_000;
    expect(cb.canExecute()).toEqual({ allowed: true, isProbe: true });
    expect(cb.canExecute().allowed).toBe(false); // 2nd concurrent probe blocked

    cb.recordSuccess(true);
    expect(cb.getSnapshot().state).toBe('half_open');
    expect(cb.canExecute()).toEqual({ allowed: true, isProbe: true });
    cb.recordSuccess(true);
    expect(cb.getSnapshot().state).toBe('closed');
  });

  it('never consumes attempt budget offline, honors Retry-After, routes timeouts to reconciliation, and prevents priority starvation', () => {
    const nowMs = Date.parse('2026-12-28T12:00:00.000Z');
    const clock = { now: () => nowMs, monotonicNow: () => 0 };
    const engine = new RetryDecisionEngine({
      policy: DEFAULT_RETRY_POLICY,
      clock,
      rng: createSeededRng(7),
      budget: new TokenBucketBudget(10, 1, nowMs),
    });

    // Offline waiting preserves budget (`RET-018`)
    expect(
      engine.evaluate({
        classification: classifyStructuredErrorCode('NETWORK_OFFLINE'),
        currentAttemptCount: 0,
        firstAttemptAtMs: null,
        previousBackoffDelayMs: 0,
        isOnline: false,
      }).type,
    ).toBe('wait_for_network');

    // Rate-limited honors Retry-After floor (`RET-019`)
    const rl = engine.evaluate({
      classification: classifyStructuredErrorCode('HTTP_429'),
      currentAttemptCount: 0,
      firstAttemptAtMs: nowMs,
      previousBackoffDelayMs: 0,
      retryAfterHeader: '12',
      isOnline: true,
    });
    expect(rl.type).toBe('schedule');
    if (rl.type === 'schedule') expect(rl.delayMs).toBeGreaterThanOrEqual(12_000);

    // Timeout routes to idempotency reconciliation (`RET-004`, `RET-005`)
    expect(
      engine.evaluate({
        classification: classifyStructuredErrorCode('REQUEST_TIMEOUT'),
        currentAttemptCount: 1,
        firstAttemptAtMs: nowMs,
        previousBackoffDelayMs: 1000,
        isOnline: true,
      }).type,
    ).toBe('reconcile_unknown_outcome');

    // Auth failure waits for auth instead of burning attempts (`RET-006`)
    expect(
      engine.evaluate({
        classification: classifyStructuredErrorCode('HTTP_401'),
        currentAttemptCount: 0,
        firstAttemptAtMs: nowMs,
        previousBackoffDelayMs: 0,
        isOnline: true,
      }).type,
    ).toBe('wait_for_authentication');

    // Priority aging prevents starvation (`RET-012`)
    expect(computeFairPriority(20, 300_000, 30_000)).toBe(10);
  });

  it('spreads 1,000 synchronized reconnect retries far wider under full jitter than no jitter', () => {
    const rng = createSeededRng(12345);
    const noJitterBuckets = new Set<number>();
    const fullJitterBuckets = new Set<number>();

    for (let i = 0; i < 1000; i += 1) {
      const noJ = computeJitteredDelay(2, { ...DEFAULT_RETRY_POLICY, jitter: 'none' }, { rng });
      const fullJ = computeJitteredDelay(2, { ...DEFAULT_RETRY_POLICY, jitter: 'full' }, { rng });
      noJitterBuckets.add(Math.floor(noJ.delayMs / 250));
      fullJitterBuckets.add(Math.floor(fullJ.delayMs / 250));
    }

    // No jitter puts all 1,000 retries into 1 spike bucket; full jitter spreads them!
    expect(noJitterBuckets.size).toBe(1);
    expect(fullJitterBuckets.size).toBeGreaterThanOrEqual(10);
  });
});
