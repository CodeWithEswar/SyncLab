import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RETRY_POLICY,
  TokenBucketBudget,
  calculateExponentialBackoff,
  computeJitteredDelay,
  createSeededRng,
  parseRetryAfterHeader,
  previewBackoffSeries,
  validateRetryPolicy,
} from '../index.js';

describe('Backoff, Jitter, Retry-After & TokenBucketBudget (Phase 14)', () => {
  it('caps exponential backoff safely and prevents overflow', () => {
    expect(calculateExponentialBackoff(0, DEFAULT_RETRY_POLICY)).toBe(1000);
    expect(calculateExponentialBackoff(3, DEFAULT_RETRY_POLICY)).toBe(8000);
    expect(calculateExponentialBackoff(10, DEFAULT_RETRY_POLICY)).toBe(60_000);
    expect(calculateExponentialBackoff(500, DEFAULT_RETRY_POLICY)).toBe(60_000);
  });

  it('validates retry policies and rejects invalid bounds', () => {
    expect(validateRetryPolicy(DEFAULT_RETRY_POLICY).ok).toBe(true);
    expect(validateRetryPolicy({ ...DEFAULT_RETRY_POLICY, baseDelayMs: 0 }).ok).toBe(false);
    expect(validateRetryPolicy({ ...DEFAULT_RETRY_POLICY, multiplier: 0.5 }).ok).toBe(false);
    expect(validateRetryPolicy({ ...DEFAULT_RETRY_POLICY, maxDelayMs: 500 }).ok).toBe(false);
  });

  it('produces deterministic seeded jitter series and respects bounds across strategies', () => {
    const s1 = previewBackoffSeries({ ...DEFAULT_RETRY_POLICY, jitter: 'full' }, 42);
    const s2 = previewBackoffSeries({ ...DEFAULT_RETRY_POLICY, jitter: 'full' }, 42);
    expect(s1).toEqual(s2);

    fc.assert(
      fc.property(
        fc.constantFrom('none', 'full', 'equal', 'decorrelated' as const),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 100000 }),
        (jitter, attempt, seed) => {
          const policy = { ...DEFAULT_RETRY_POLICY, jitter };
          const res = computeJitteredDelay(attempt, policy, {
            rng: createSeededRng(seed),
            previousDelayMs: 2000,
          });
          expect(Number.isFinite(res.delayMs)).toBe(true);
          expect(res.delayMs).toBeGreaterThanOrEqual(0);
          expect(res.delayMs).toBeLessThanOrEqual(policy.maxDelayMs);
          if (jitter === 'equal') {
            expect(res.delayMs).toBeGreaterThanOrEqual(Math.floor(res.cappedDelayMs / 2));
          }
          if (jitter === 'none') {
            expect(res.delayMs).toBe(res.cappedDelayMs);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('parses Retry-After seconds and HTTP dates safely while rejecting malformed inputs', () => {
    const now = Date.parse('2026-12-28T12:00:00.000Z');
    expect(parseRetryAfterHeader('15', now)).toEqual({ delayMs: 15_000, clamped: false });
    expect(parseRetryAfterHeader('999999', now, 60_000)).toEqual({
      delayMs: 60_000,
      clamped: true,
    });
    expect(parseRetryAfterHeader('Mon, 28 Dec 2026 12:00:30 GMT', now)).toEqual({
      delayMs: 30_000,
      clamped: false,
    });
    expect(parseRetryAfterHeader('-5', now)).toBeNull();
    expect(parseRetryAfterHeader('not-a-date', now)).toBeNull();
    expect(parseRetryAfterHeader('', now)).toBeNull();
  });

  it('enforces TokenBucketBudget limits and handles backward clock jumps safely', () => {
    const bucket = new TokenBucketBudget(3, 1, 10_000);
    expect(bucket.tryConsume(10_000)).toBe(true);
    expect(bucket.tryConsume(10_000)).toBe(true);
    expect(bucket.tryConsume(10_000)).toBe(true);
    expect(bucket.tryConsume(10_000)).toBe(false);
    // Backward clock jump must not break bucket
    expect(bucket.tryConsume(5_000)).toBe(false);
    // Forward 2s refills 2 tokens
    expect(bucket.getAvailable(12_000)).toBe(2);
    expect(bucket.tryConsume(12_000)).toBe(true);
  });
});
