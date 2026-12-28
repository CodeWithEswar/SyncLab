import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { G_COUNTER_V1, PN_COUNTER_V1 } from '@synclab/algorithms';
import { AdaptiveBatchController } from '../performance/adaptive-batcher.js';
import { BoundedLruCache } from '../performance/bounded-cache.js';
import { OUTBOX_STATUSES, type OutboxStatus } from '../queues/contracts.js';
import { OUTBOX_TRANSITIONS, canTransitionOutbox } from '../queues/state-machine.js';
import { evaluateQualityReadiness, simulateDuplicateDeliveryInventory } from './readiness.js';

const FIXED_SEED = 20261228;

const gCounterArb = fc
  .record({
    a: fc.integer({ min: 0, max: 500 }),
    b: fc.integer({ min: 0, max: 500 }),
    c: fc.integer({ min: 0, max: 500 }),
  })
  .map(({ a, b, c }) => {
    const counts: Record<string, string> = {};
    if (a > 0) counts['replica-a'] = String(a);
    if (b > 0) counts['replica-b'] = String(b);
    if (c > 0) counts['replica-c'] = String(c);
    return { counts };
  });

const pnCounterArb = fc.tuple(gCounterArb, gCounterArb).map(([positive, negative]) => ({
  positive,
  negative,
}));

describe('Phase 38 — Property-Based & Model-Based Verification (seed=20261228)', () => {
  it('verifies G-Counter and PN-Counter semilattice laws (commutativity, associativity, idempotence)', () => {
    fc.assert(
      fc.property(gCounterArb, gCounterArb, gCounterArb, (a, b, c) => {
        expect(G_COUNTER_V1.merge(a, b)).toEqual(G_COUNTER_V1.merge(b, a));
        expect(G_COUNTER_V1.merge(G_COUNTER_V1.merge(a, b), c)).toEqual(
          G_COUNTER_V1.merge(a, G_COUNTER_V1.merge(b, c)),
        );
        expect(G_COUNTER_V1.merge(a, a)).toEqual(a);
      }),
      { seed: FIXED_SEED, numRuns: 100 },
    );

    fc.assert(
      fc.property(pnCounterArb, pnCounterArb, pnCounterArb, (a, b, c) => {
        expect(PN_COUNTER_V1.merge(a, b)).toEqual(PN_COUNTER_V1.merge(b, a));
        expect(PN_COUNTER_V1.merge(PN_COUNTER_V1.merge(a, b), c)).toEqual(
          PN_COUNTER_V1.merge(a, PN_COUNTER_V1.merge(b, c)),
        );
        expect(PN_COUNTER_V1.merge(a, a)).toEqual(a);
      }),
      { seed: FIXED_SEED, numRuns: 100 },
    );
  });

  it('verifies outbox queue state machine matches reference transitions strictly', () => {
    const statusArb = fc.constantFrom<OutboxStatus>(...OUTBOX_STATUSES);
    fc.assert(
      fc.property(statusArb, statusArb, (from, to) => {
        const expected = OUTBOX_TRANSITIONS[from].includes(to);
        expect(canTransitionOutbox(from, to)).toBe(expected);
      }),
      { seed: FIXED_SEED, numRuns: 200 },
    );
  });

  it('verifies BoundedLruCache never leaks across tenants or exceeds entry/byte bounds', () => {
    const scopeA = { accountId: 'acct-a', workspaceId: 'ws-1', projectId: 'proj-1' };
    const scopeB = { accountId: 'acct-b', workspaceId: 'ws-1', projectId: 'proj-1' };

    const opArb = fc.record({
      kind: fc.constantFrom<'setA' | 'getA' | 'getB' | 'invA'>('setA', 'getA', 'getB', 'invA'),
      key: fc.constantFrom('k1', 'k2', 'k3', 'k4', 'k5'),
      size: fc.integer({ min: 5, max: 60 }),
    });

    fc.assert(
      fc.property(fc.array(opArb, { minLength: 1, maxLength: 40 }), (ops) => {
        const cache = new BoundedLruCache<string>({ maxEntries: 4, maxBytes: 120 });
        for (const op of ops) {
          if (op.kind === 'setA') cache.set(scopeA, op.key, `secret-${op.key}`, op.size);
          else if (op.kind === 'getA') cache.get(scopeA, op.key);
          else if (op.kind === 'getB') expect(cache.get(scopeB, op.key)).toBeUndefined();
          else cache.invalidateByScope(scopeA);

          const m = cache.getMetrics();
          expect(m.entries).toBeLessThanOrEqual(4);
          expect(m.bytes).toBeLessThanOrEqual(120);
        }
      }),
      { seed: FIXED_SEED, numRuns: 100 },
    );
  });

  it('verifies AdaptiveBatchController stays clamped inside bounds and ignores auth/validation errors', () => {
    const obsArb = fc.record({
      outcome: fc.constantFrom<
        'success' | 'retryable_congestion' | 'timeout' | 'authorization_error' | 'validation_error'
      >('success', 'retryable_congestion', 'timeout', 'authorization_error', 'validation_error'),
      latencyMs: fc.integer({ min: 1, max: 2000 }),
    });

    fc.assert(
      fc.property(fc.array(obsArb, { minLength: 1, maxLength: 30 }), (obsList) => {
        const ctrl = new AdaptiveBatchController({
          minBatchSize: 2,
          maxBatchSize: 30,
          initialBatchSize: 10,
          maxPayloadBytes: 64 * 1024,
          targetLatencyMs: 200,
          ewmaAlpha: 0.3,
          increaseStreakRequired: 2,
          additiveStep: 4,
          backoffFactor: 0.5,
        });
        for (const obs of obsList) {
          const before = ctrl.getSnapshot().currentBatchSize;
          const after = ctrl.record({
            outcome: obs.outcome,
            latencyMs: obs.latencyMs,
            batchSize: before,
            payloadBytes: 512,
          }).currentBatchSize;
          expect(after).toBeGreaterThanOrEqual(2);
          expect(after).toBeLessThanOrEqual(30);
          if (obs.outcome === 'authorization_error' || obs.outcome === 'validation_error') {
            expect(after).toBe(before);
          }
        }
      }),
      { seed: FIXED_SEED, numRuns: 100 },
    );
  });

  it('evaluates quality readiness honestly and models duplicate delivery inventory', () => {
    const initial = evaluateQualityReadiness({});
    expect(initial.verdict).toBe('incomplete');
    expect(initial.unknown).toBe(11);

    const blocked = evaluateQualityReadiness({ 'remote-ci': 'blocked' });
    expect(blocked.verdict).toBe('blocked');

    const safe = simulateDuplicateDeliveryInventory({
      initialInventory: 100,
      deviceASale: 10,
      deviceBSale: 20,
      duplicateDeliveriesOfA: 3,
      idempotencyEnabled: true,
    });
    expect(safe.actualStock).toBe(70);
    expect(safe.duplicateEffects).toBe(0);
    expect(safe.invariantViolated).toBe(false);

    const unsafe = simulateDuplicateDeliveryInventory({
      initialInventory: 100,
      deviceASale: 10,
      deviceBSale: 20,
      duplicateDeliveriesOfA: 3,
      idempotencyEnabled: false,
    });
    expect(unsafe.actualStock).toBe(40);
    expect(unsafe.duplicateEffects).toBe(3);
    expect(unsafe.invariantViolated).toBe(true);
  });
});
