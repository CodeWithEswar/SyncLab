import { describe, expect, it, vi } from 'vitest';
import {
  NETWORK_PRESETS_V1,
  NetworkFailureEngine,
  estimateFirstAttemptResponseRate,
  validateNetworkPolicy,
  type NetworkConditionPolicy,
} from '../index.js';

const instantWait = async () => Promise.resolve();

function makePolicy(overrides: Partial<NetworkConditionPolicy> = {}): NetworkConditionPolicy {
  const ideal = NETWORK_PRESETS_V1[0];
  if (!ideal) throw new Error('Expected preset');
  return {
    policyId: 'pol-1',
    version: 1,
    revision: 1,
    deviceId: 'dev-b',
    name: 'Test Policy',
    enabled: true,
    seed: 'seed-2026',
    outbound: { ...ideal.outbound, baseLatencyMs: 0 },
    inbound: { ...ideal.inbound, baseLatencyMs: 0 },
    blackout: false,
    timeoutMs: 5_000,
    clockOffsetMs: 0,
    ...overrides,
  };
}

describe('Phase 23: NetworkFailureEngine fault composition & isolation', () => {
  it('distinguishes request loss (never dispatches) from response loss (dispatched, uncertain)', async () => {
    const engine = new NetworkFailureEngine();
    const transport = vi.fn().mockResolvedValue({ committed: true });

    // 100% outbound request loss -> transport NEVER called!
    engine.setPolicy(
      makePolicy({
        outbound: { ...makePolicy().outbound, lossProbability: 1 },
      }),
    );
    const reqLoss = await engine.execute(
      { deviceId: 'dev-b', correlationId: 'c1', payload: { x: 1 }, waitMs: instantWait },
      transport,
    );
    expect(reqLoss.ok).toBe(false);
    if (!reqLoss.ok) {
      expect(reqLoss.reason).toBe('request_dropped');
      expect(reqLoss.possiblyDispatched).toBe(false);
    }
    expect(transport).not.toHaveBeenCalled();

    // 100% inbound response loss -> transport WAS called, outcome uncertain!
    engine.setPolicy(
      makePolicy({
        inbound: { ...makePolicy().inbound, lossProbability: 1 },
      }),
    );
    const resLoss = await engine.execute(
      { deviceId: 'dev-b', correlationId: 'c2', payload: { x: 2 }, waitMs: instantWait },
      transport,
    );
    expect(resLoss.ok).toBe(false);
    if (!resLoss.ok) {
      expect(resLoss.reason).toBe('response_suppressed');
      expect(resLoss.possiblyDispatched).toBe(true);
    }
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('delivers bounded duplicate copies preserving identity and isolates sibling devices', async () => {
    const engine = new NetworkFailureEngine();
    engine.setPolicy(
      makePolicy({
        deviceId: 'dev-b',
        outbound: {
          ...makePolicy().outbound,
          duplicateProbability: 1,
          maxAdditionalCopies: 2,
        },
      }),
    );

    const seenAttempts: number[] = [];
    const dupRes = await engine.execute(
      { deviceId: 'dev-b', correlationId: 'op-1', payload: { op: 1 }, waitMs: instantWait },
      async (i) => {
        seenAttempts.push(i);
        return 'ok';
      },
    );
    expect(dupRes.ok).toBe(true);
    expect(dupRes.dispatchCount).toBe(3); // 1 original + 2 copies
    expect(seenAttempts).toEqual([0, 1, 2]);

    // Sibling device A has NO policy -> untouched pass-through!
    const sibling = await engine.execute(
      { deviceId: 'dev-a', correlationId: 'op-2', payload: { op: 2 }, waitMs: instantWait },
      async () => 'ok',
    );
    expect(sibling.ok).toBe(true);
    expect(sibling.dispatchCount).toBe(1);
  });

  it('enforces blackout, timeout, clock offset isolation, emergency disable & policy bounds', async () => {
    const engine = new NetworkFailureEngine();
    engine.setPolicy(makePolicy({ blackout: true, clockOffsetMs: 60_000 }));
    const blocked = await engine.execute(
      { deviceId: 'dev-b', correlationId: 'c3', payload: null, waitMs: instantWait },
      async () => 'ok',
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toBe('blackout');

    // Device clock offset NEVER mutates trusted auth clock
    const trusted = 1_000_000;
    expect(engine.getSimulatedDeviceWallTimeMs('dev-b', trusted)).toBe(1_060_000);
    expect(engine.getSimulatedDeviceWallTimeMs('dev-a', trusted)).toBe(trusted);

    // Timeout before dispatch
    engine.setPolicy(
      makePolicy({
        timeoutMs: 100,
        outbound: { ...makePolicy().outbound, baseLatencyMs: 500 },
      }),
    );
    const timedOut = await engine.execute(
      { deviceId: 'dev-b', correlationId: 'c4', payload: null, waitMs: instantWait },
      async () => 'ok',
    );
    expect(timedOut.ok).toBe(false);
    if (!timedOut.ok) {
      expect(timedOut.reason).toBe('timeout_before_dispatch');
      expect(timedOut.possiblyDispatched).toBe(false);
    }

    // Emergency disable clears enabled + blackout without throwing
    expect(engine.disableAllPolicies()).toBe(1);
    expect(engine.getPolicy('dev-b')?.enabled).toBe(false);

    // Validation rejects out-of-bounds copies & probabilities
    expect(() =>
      validateNetworkPolicy(
        makePolicy({ outbound: { ...makePolicy().outbound, maxAdditionalCopies: 20 } }),
      ),
    ).toThrow(/maxAdditionalCopies/);

    const est = estimateFirstAttemptResponseRate(0.1, 0.05);
    expect(est.successRate).toBeCloseTo(0.855, 6);
    expect(est.lossRate).toBeCloseTo(0.145, 6);
  });
});
