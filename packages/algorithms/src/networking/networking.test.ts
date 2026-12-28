import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BandwidthThrottleBucket,
  BoundedReorderBuffer,
  VirtualClockScheduler,
  createIsolatedRandomStream,
  deriveStreamSeed,
  measureApplicationPayloadBytes,
  sampleBernoulli,
  sampleUniformJitteredDelayMs,
} from './index.js';

describe('Phase 23: seeded streams, virtual clock, bandwidth & reorder algorithms', () => {
  it('produces reproducible isolated PRNG streams and honors probability boundaries (NET-013)', () => {
    const s1 = createIsolatedRandomStream('seed-alpha', 'dev-1', 'outbound', 'loss');
    const s2 = createIsolatedRandomStream('seed-alpha', 'dev-1', 'outbound', 'loss');
    const sOther = createIsolatedRandomStream('seed-alpha', 'dev-2', 'outbound', 'loss');

    const seq1 = Array.from({ length: 8 }, () => s1());
    const seq2 = Array.from({ length: 8 }, () => s2());
    const seqOther = Array.from({ length: 8 }, () => sOther());

    expect(seq1).toEqual(seq2);
    expect(seq1).not.toEqual(seqOther);
    expect(deriveStreamSeed('a', 'b')).not.toBe(deriveStreamSeed('a', 'c'));

    expect(sampleBernoulli(0, () => 0)).toBe(false);
    expect(sampleBernoulli(1, () => 0.9999)).toBe(true);
    expect(() => sampleBernoulli(1.2, () => 0.5)).toThrow(/Invalid probability/);
  });

  it('always produces nonnegative jittered delays (PBT)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5_000 }),
        fc.integer({ min: 0, max: 5_000 }),
        fc.double({ min: 0, max: 0.9999, noNaN: true }),
        (base, jitter, sample) => {
          const delay = sampleUniformJitteredDelayMs(base, jitter, () => sample);
          expect(delay).toBeGreaterThanOrEqual(0);
          expect(delay).toBeLessThanOrEqual(base + jitter);
        },
      ),
      { seed: 20261228, numRuns: 50 },
    );
  });

  it('executes VirtualClockScheduler deterministically, respects cancel, and forbids moving backwards', () => {
    const clock = new VirtualClockScheduler({ initialTimeMs: 100 });
    const order: string[] = [];

    clock.schedule({
      eventId: 'e-b',
      delayMs: 50,
      priority: 2,
      label: 'b',
      callback: () => order.push('b'),
    });
    clock.schedule({
      eventId: 'e-a',
      delayMs: 50,
      priority: 1,
      label: 'a',
      callback: () => order.push('a'),
    });
    clock.schedule({ eventId: 'e-c', delayMs: 10, label: 'c', callback: () => order.push('c') });
    clock.schedule({
      eventId: 'e-cancel',
      delayMs: 20,
      label: 'x',
      callback: () => order.push('x'),
    });
    clock.cancel('e-cancel');

    const executed = clock.advanceTo(200);
    expect(executed).toBe(3);
    expect(order).toEqual(['c', 'a', 'b']);
    expect(clock.nowMs()).toBe(200);
    expect(() => clock.advanceTo(50)).toThrow(/backwards/);
  });

  it('throttles bandwidth via TokenBucketBudget and reorders deterministically within bounds', () => {
    const payloadBytes = measureApplicationPayloadBytes({ hello: 'synclab' });
    expect(payloadBytes).toBeGreaterThan(0);

    const throttle = new BandwidthThrottleBucket(16, 0, 0.25); // 2000 B/s, capacity 500 B
    expect(throttle.tryAdmit(400, 0).admitted).toBe(true);
    const blocked = throttle.tryAdmit(400, 0);
    expect(blocked.admitted).toBe(false);
    expect(blocked.waitMs).toBeGreaterThan(0);
    expect(throttle.tryAdmit(400, 2_000).admitted).toBe(true);

    const reorder = new BoundedReorderBuffer<string>(4, 1_000);
    reorder.enqueue('late', 0, 500, 1);
    reorder.enqueue('early', 0, 100, 2);
    expect(reorder.flushReady(200)).toEqual(['early']);
    expect(reorder.flushReady(600)).toEqual(['late']);
  });
});
