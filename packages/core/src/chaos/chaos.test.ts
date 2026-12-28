import { describe, expect, it } from 'vitest';
import {
  ChaosExperimentRunner,
  FLAGSHIP_PROJECT_ID,
  FLAGSHIP_SCENARIOS,
  FLAGSHIP_WORKSPACE_ID,
  FaultOverlayRegistry,
  compileChaosScenario,
  computeExperimentVerdict,
  evaluateReliabilityAssertions,
  type ChaosScenarioV1,
} from '../index.js';

describe('Phase 24: scenario compiler, overlays, runner, assertions & emergency stop', () => {
  it('compiles flagship scenarios deterministically with stable SHA-256 fingerprints', async () => {
    const partition = FLAGSHIP_SCENARIOS[0];
    if (!partition) throw new Error('Expected flagship scenario');

    const p1 = await compileChaosScenario(partition, {
      authorizedDeviceIds: new Set(partition.targetDeviceIds),
      expectedWorkspaceId: FLAGSHIP_WORKSPACE_ID,
      expectedProjectId: FLAGSHIP_PROJECT_ID,
    });
    const p2 = await compileChaosScenario(
      { ...partition, actions: [...partition.actions].reverse() },
      {
        authorizedDeviceIds: new Set(partition.targetDeviceIds),
        expectedWorkspaceId: FLAGSHIP_WORKSPACE_ID,
        expectedProjectId: FLAGSHIP_PROJECT_ID,
      },
    );

    expect(p1.planFingerprint).toBe(p2.planFingerprint);
    expect(p1.orderedActions[0]?.actionId).toBe('a1-baseline');
    expect(p1.orderedActions[p1.orderedActions.length - 1]?.actionId).toBe('a8-verify');
  });

  it('rejects cyclic dependencies, unauthorized devices, and cross-tenant scopes', async () => {
    const base = FLAGSHIP_SCENARIOS[0];
    if (!base) throw new Error('Expected flagship scenario');

    const cyclic: ChaosScenarioV1 = {
      ...base,
      actions: [
        {
          actionId: 'x',
          kind: 'experiment.marker',
          targetDeviceId: 'alpha',
          startOffsetMs: 0,
          durationMs: null,
          dependsOn: ['y'],
          label: 'x',
          parameters: {},
        },
        {
          actionId: 'y',
          kind: 'experiment.marker',
          targetDeviceId: 'alpha',
          startOffsetMs: 1_000,
          durationMs: null,
          dependsOn: ['x'],
          label: 'y',
          parameters: {},
        },
      ],
    };
    await expect(
      compileChaosScenario(cyclic, {
        authorizedDeviceIds: new Set(['alpha', 'beta', 'gamma']),
        expectedWorkspaceId: FLAGSHIP_WORKSPACE_ID,
        expectedProjectId: FLAGSHIP_PROJECT_ID,
      }),
    ).rejects.toThrow(/Cyclic action dependency/);

    await expect(
      compileChaosScenario(base, {
        authorizedDeviceIds: new Set(['alpha']), // missing beta & gamma
        expectedWorkspaceId: FLAGSHIP_WORKSPACE_ID,
        expectedProjectId: FLAGSHIP_PROJECT_ID,
      }),
    ).rejects.toThrow(/Unauthorized or unknown target device/);

    await expect(
      compileChaosScenario(base, {
        authorizedDeviceIds: new Set(base.targetDeviceIds),
        expectedWorkspaceId: '00000000-0000-4000-8000-000000000099',
        expectedProjectId: FLAGSHIP_PROJECT_ID,
      }),
    ).rejects.toThrow(/Cross-tenant/);
  });

  it('composes overlapping overlays cleanly and preserves unrelated policies on removal (CHAOS-022)', () => {
    const reg = new FaultOverlayRegistry();
    reg.add({
      overlayId: 'ov-run1',
      runId: 'run-1',
      deviceId: 'beta',
      priority: 10,
      blackout: true,
    });
    reg.add({
      overlayId: 'ov-run2',
      runId: 'run-2',
      deviceId: 'beta',
      priority: 20,
      baseLatencyMs: 300,
    });

    const both = reg.getEffectiveForDevice('beta');
    expect(both.blackout).toBe(true);
    expect(both.baseLatencyMs).toBe(300);

    reg.removeByRun('run-1');
    const after = reg.getEffectiveForDevice('beta');
    expect(after.blackout).toBe(false);
    expect(after.baseLatencyMs).toBe(300);
    expect(after.activeOverlayIds).toEqual(['ov-run2']);
  });

  it('enforces exclusive device reservation, emergency stop, and honest assertion verdicts (CHAOS-016..024)', async () => {
    const runner = new ChaosExperimentRunner();
    const gen1 = runner.reserveDevices('run-a', ['alpha', 'beta']);
    expect(() => runner.reserveDevices('run-b', ['beta'])).toThrow(/already reserved/);

    runner.overlays.add({
      overlayId: 'ov-a',
      runId: 'run-a',
      deviceId: 'alpha',
      priority: 1,
      blackout: true,
    });
    const stop = runner.emergencyStop('run-a');
    expect(stop.removedOverlays).toBe(1);
    expect(stop.releasedDevices).toBe(2);
    expect(runner.isGenerationCurrent('run-a', gen1)).toBe(false);

    // Missing evidence MUST return inconclusive — never passed!
    const defs = FLAGSHIP_SCENARIOS[0]?.assertions ?? [];
    const missingResults = evaluateReliabilityAssertions(defs, {
      coveredOperationCount: null,
      authoritativeEffectCount: null,
      lostTransactionCount: null,
      replicasConverged: null,
      finalInventoryValue: null,
      remainingFaultOverlayCount: null,
    });
    expect(computeExperimentVerdict(missingResults)).toBe('inconclusive');

    // Failed inventory assertion MUST return failed
    const failedResults = evaluateReliabilityAssertions(defs, {
      coveredOperationCount: 2,
      authoritativeEffectCount: 2,
      lostTransactionCount: 0,
      replicasConverged: true,
      finalInventoryValue: 80, // expected 70!
      remainingFaultOverlayCount: 0,
    });
    expect(computeExperimentVerdict(failedResults)).toBe('failed');
  });
});
