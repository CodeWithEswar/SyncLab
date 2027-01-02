import {
  NetworkFailureEngine,
  type ChaosExperimentRunner,
  type ChaosScenarioV1,
  type CompiledExecutionPlan,
  type ExperimentReport,
  type NetworkConditionPolicy,
} from '@synclab/core';

interface QueuedChaosOp {
  readonly opId: string;
  readonly deviceId: string;
  readonly delta: number;
  readonly label: string;
}

export interface ChaosExecutionSummary {
  readonly report: ExperimentReport;
  readonly executionMs: number;
  readonly totalDispatches: number;
  readonly duplicatesBlocked: number;
  readonly unknownOutcomesRecovered: number;
  readonly perReplicaBalances: Readonly<Record<string, number>>;
}

function makeDefaultPolicy(deviceId: string, seed: string): NetworkConditionPolicy {
  const zero = {
    baseLatencyMs: 0,
    jitterMs: 0,
    lossProbability: 0,
    duplicateProbability: 0,
    maxAdditionalCopies: 0,
    reorderProbability: 0,
    reorderWindowMs: 0,
    bandwidthKbps: null,
  };
  return {
    policyId: `chaos-pol-${deviceId}`,
    version: 1,
    revision: 1,
    deviceId,
    name: 'Chaos Baseline',
    enabled: true,
    seed,
    outbound: { ...zero },
    inbound: { ...zero },
    blackout: false,
    timeoutMs: 10_000,
    clockOffsetMs: 0,
  };
}

/**
 * Executes a compiled ChaosScenarioV1 deterministically through @synclab/core's
 * real NetworkFailureEngine and ChaosExperimentRunner overlay manager.
 *
 * Replaces hardcoded assertion evidence with actual computed outcomes from:
 * - per-device durable outbox queues
 * - NetworkFailureEngine fault interception (latency, blackout, loss, duplication)
 * - immutable operationId idempotency receipt table
 * - recovery reconciliation & replica balance convergence verification
 *
 * Runs strictly in isolated runtime memory (never mutates real PostgreSQL project
 * records or OS networking).
 */
export async function executeChaosScenario(
  runner: ChaosExperimentRunner,
  runId: string,
  scenario: ChaosScenarioV1,
  plan: CompiledExecutionPlan,
): Promise<ChaosExecutionSummary> {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const gen = runner.reserveDevices(runId, plan.resolvedTargetIds);
  const net = new NetworkFailureEngine();

  const devicePolicies = new Map<string, NetworkConditionPolicy>();
  for (const deviceId of plan.resolvedTargetIds) {
    const p = makeDefaultPolicy(deviceId, `${scenario.seed}-${deviceId}`);
    devicePolicies.set(deviceId, p);
    net.setPolicy(p);
  }

  // Real runtime state for inventory & idempotent authoritative commits
  let hasInventoryBaseline = false;
  let baselineInventory = 0;
  const localOutboxes = new Map<string, QueuedChaosOp[]>();
  const replicaBalances = new Map<string, number>();
  for (const deviceId of plan.resolvedTargetIds) {
    localOutboxes.set(deviceId, []);
    replicaBalances.set(deviceId, 0);
  }

  const allCreatedOps: QueuedChaosOp[] = [];
  const authoritativeReceipts = new Map<string, { delta: number }>();
  const uncertainOpIds = new Set<string>();
  let totalDispatches = 0;
  let duplicatesBlocked = 0;
  let unknownOutcomesRecovered = 0;
  const executedActionIds: string[] = [];

  const updatePolicy = (
    deviceId: string,
    patch: (prev: NetworkConditionPolicy) => NetworkConditionPolicy,
  ) => {
    const prev = devicePolicies.get(deviceId) ?? makeDefaultPolicy(deviceId, scenario.seed);
    const next = patch({ ...prev, revision: prev.revision + 1 });
    devicePolicies.set(deviceId, next);
    net.setPolicy(next);
  };

  const commitAuthoritatively = async (op: QueuedChaosOp): Promise<{ status: 'applied' | 'duplicate' }> => {
    if (authoritativeReceipts.has(op.opId)) {
      duplicatesBlocked += 1;
      return { status: 'duplicate' };
    }
    authoritativeReceipts.set(op.opId, { delta: op.delta });
    return { status: 'applied' };
  };

  const dispatchOp = async (op: QueuedChaosOp, isRetry = false): Promise<boolean> => {
    const res = await net.execute(
      {
        deviceId: op.deviceId,
        correlationId: op.opId,
        payload: { opId: op.opId, delta: op.delta },
        waitMs: async () => Promise.resolve(),
      },
      () => commitAuthoritatively(op),
    );
    totalDispatches += res.dispatchCount;
    if (res.ok) {
      if (isRetry && uncertainOpIds.has(op.opId)) {
        unknownOutcomesRecovered += 1;
        uncertainOpIds.delete(op.opId);
      }
      return true;
    }
    if (res.possiblyDispatched) {
      uncertainOpIds.add(op.opId);
    }
    return false;
  };

  const flushAndSyncAllReplicas = async () => {
    for (const [, queue] of localOutboxes.entries()) {
      const remaining: QueuedChaosOp[] = [];
      for (const op of queue) {
        const ok = await dispatchOp(op, true);
        if (!ok) remaining.push(op);
      }
      queue.length = 0;
      queue.push(...remaining);
    }

    // Pull authoritative committed movements to every replica
    if (hasInventoryBaseline) {
      let totalDelta = 0;
      for (const rec of authoritativeReceipts.values()) {
        totalDelta += rec.delta;
      }
      const authoritativeBalance = baselineInventory + totalDelta;
      for (const deviceId of plan.resolvedTargetIds) {
        replicaBalances.set(deviceId, authoritativeBalance);
      }
    }
  };

  try {
    for (const act of plan.orderedActions) {
      if (act.kind === 'checkpoint.capture') {
        const init = act.parameters['initialInventory'];
        if (typeof init === 'number' && Number.isFinite(init)) {
          hasInventoryBaseline = true;
          baselineInventory = init;
          for (const deviceId of plan.resolvedTargetIds) {
            replicaBalances.set(deviceId, init);
          }
        }
      } else if (act.kind === 'network.set-latency') {
        const ms = Number(act.parameters['baseLatencyMs'] ?? 0);
        updatePolicy(act.targetDeviceId, (p) => ({
          ...p,
          outbound: { ...p.outbound, baseLatencyMs: ms },
        }));
      } else if (act.kind === 'network.blackout') {
        runner.overlays.add({
          overlayId: `ov-${act.actionId}`,
          runId,
          deviceId: act.targetDeviceId,
          priority: 10,
          blackout: true,
        });
        updatePolicy(act.targetDeviceId, (p) => ({ ...p, blackout: true, enabled: true }));
      } else if (act.kind === 'network.set-loss') {
        const inboundLoss = Number(act.parameters['inboundLoss'] ?? 0);
        const outboundLoss = Number(act.parameters['outboundLoss'] ?? 0);
        updatePolicy(act.targetDeviceId, (p) => ({
          ...p,
          inbound: { ...p.inbound, lossProbability: inboundLoss },
          outbound: { ...p.outbound, lossProbability: outboundLoss },
        }));
      } else if (act.kind === 'network.set-duplication') {
        const dup = Number(act.parameters['duplicateProbability'] ?? 1);
        updatePolicy(act.targetDeviceId, (p) => ({
          ...p,
          outbound: {
            ...p.outbound,
            duplicateProbability: Math.max(0, Math.min(1, dup)),
            maxAdditionalCopies: 1,
          },
        }));
        // Replay most recent op on this device through the duplication-enabled engine
        const lastOpForDevice = [...allCreatedOps]
          .reverse()
          .find((o) => o.deviceId === act.targetDeviceId);
        if (lastOpForDevice) {
          await dispatchOp(lastOpForDevice, true);
        }
      } else if (act.kind === 'workload.update' || act.kind === 'workload.create') {
        const rawDelta = act.parameters['delta'];
        const delta = typeof rawDelta === 'number' && Number.isFinite(rawDelta) ? rawDelta : 0;
        const rawOpId = act.parameters['opId'];
        const opId =
          typeof rawOpId === 'string' && rawOpId.length > 0
            ? rawOpId
            : `${runId}-${act.actionId}`;
        const op: QueuedChaosOp = {
          opId,
          deviceId: act.targetDeviceId,
          delta,
          label: act.label,
        };
        allCreatedOps.push(op);

        // Apply durably to local replica immediately
        if (hasInventoryBaseline) {
          const cur = replicaBalances.get(act.targetDeviceId) ?? baselineInventory;
          replicaBalances.set(act.targetDeviceId, cur + delta);
        }

        // Attempt dispatch; retain in outbox if blocked, dropped, or ack-suppressed
        const delivered = await dispatchOp(op, false);
        if (!delivered) {
          localOutboxes.get(act.targetDeviceId)?.push(op);
        }
      } else if (act.kind === 'network.restore') {
        runner.overlays.removeByRun(runId);
        for (const deviceId of plan.resolvedTargetIds) {
          const fresh = makeDefaultPolicy(deviceId, scenario.seed);
          devicePolicies.set(deviceId, fresh);
          net.setPolicy(fresh);
        }
      } else if (act.kind === 'sync.request') {
        await flushAndSyncAllReplicas();
      } else if (act.kind === 'assertion.evaluate') {
        if (scenario.recoveryPolicy.reconcileUnknownOutcomes) {
          await flushAndSyncAllReplicas();
        }
      }

      executedActionIds.push(act.actionId);
    }

    // Final reconciliation pass when recovery policy requests synchronization
    if (scenario.recoveryPolicy.requestSynchronization) {
      await flushAndSyncAllReplicas();
    }

    let authoritativeTotalDelta = 0;
    for (const rec of authoritativeReceipts.values()) {
      authoritativeTotalDelta += rec.delta;
    }
    const finalInventoryValue = hasInventoryBaseline
      ? baselineInventory + authoritativeTotalDelta
      : null;

    const balancesArr = plan.resolvedTargetIds.map((id) => replicaBalances.get(id) ?? 0);
    const replicasConverged =
      plan.resolvedTargetIds.length === 0
        ? true
        : hasInventoryBaseline
          ? balancesArr.every((b) => b === finalInventoryValue)
          : allCreatedOps.every((op) => authoritativeReceipts.has(op.opId));

    const lostTransactionCount = allCreatedOps.filter(
      (op) => !authoritativeReceipts.has(op.opId),
    ).length;

    const remainingFaultOverlayCount = runner.overlays.countByRun(runId);
    const completedAtMs = Date.now();
    const report = runner.finalizeReport({
      runId,
      scenarioName: scenario.name,
      hypothesis: scenario.hypothesis,
      plan,
      executionGeneration: gen,
      executedActionIds,
      cancelledActionIds: [],
      evidence: {
        coveredOperationCount: allCreatedOps.length,
        authoritativeEffectCount: authoritativeReceipts.size,
        lostTransactionCount,
        replicasConverged,
        finalInventoryValue,
        remainingFaultOverlayCount,
      },
      cancelled: false,
      startedAt,
      completedAt: new Date(completedAtMs).toISOString(),
    });

    const perReplicaBalances: Record<string, number> = {};
    for (const [id, val] of replicaBalances.entries()) {
      perReplicaBalances[id] = val;
    }

    return {
      report,
      executionMs: Math.max(1, completedAtMs - startedAtMs),
      totalDispatches,
      duplicatesBlocked,
      unknownOutcomesRecovered,
      perReplicaBalances,
    };
  } finally {
    runner.overlays.removeByRun(runId);
    runner.releaseRun(runId);
  }
}
