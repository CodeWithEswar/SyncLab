import {
  DependencyGraph,
  FORBIDDEN_DIFF_KEYS,
  canonicalizeStateValue,
  sha256HexUtf8,
  topologicalSort,
} from '@synclab/algorithms';
import {
  SCENARIO_FORMAT_VERSION,
  type ChaosScenarioV1,
  type CompiledExecutionPlan,
} from './contracts.js';

/**
 * Validates and compiles a declarative chaos scenario into an immutable execution plan
 * reusing `DependencyGraph` and Kahn's `topologicalSort` (`CHAOS-002`–`006`, `O((V + E) log V)`).
 */
export async function compileChaosScenario(
  scenario: ChaosScenarioV1,
  options: {
    readonly authorizedDeviceIds: ReadonlySet<string>;
    readonly expectedWorkspaceId: string;
    readonly expectedProjectId: string;
    readonly nowIso?: string;
  },
): Promise<CompiledExecutionPlan> {
  if (scenario.formatVersion !== SCENARIO_FORMAT_VERSION) {
    throw new Error(`Unsupported scenario formatVersion (${String(scenario.formatVersion)}).`);
  }
  if (
    scenario.workspaceId !== options.expectedWorkspaceId ||
    scenario.projectId !== options.expectedProjectId
  ) {
    throw new Error('Cross-tenant scenario execution is prohibited (CHAOS-001, CHAOS-033).');
  }
  if (!scenario.seed || scenario.seed.length > 128) {
    throw new Error('Scenario seed must be 1..128 characters.');
  }
  if (
    !Number.isFinite(scenario.durationMs) ||
    scenario.durationMs <= 0 ||
    scenario.durationMs > scenario.budget.maxDurationMs
  ) {
    throw new Error(
      `Scenario durationMs (${scenario.durationMs}) exceeds budget (${scenario.budget.maxDurationMs}).`,
    );
  }
  if (scenario.targetDeviceIds.length === 0) {
    throw new Error('Scenario must resolve at least one target device.');
  }
  if (scenario.targetDeviceIds.length > scenario.budget.maxTargetDevices) {
    throw new Error(
      `Target device count (${scenario.targetDeviceIds.length}) exceeds budget (${scenario.budget.maxTargetDevices}).`,
    );
  }
  if (scenario.actions.length > scenario.budget.maxActions) {
    throw new Error(
      `Action count (${scenario.actions.length}) exceeds budget (${scenario.budget.maxActions}).`,
    );
  }

  const targetSet = new Set(scenario.targetDeviceIds);
  for (const devId of targetSet) {
    if (!options.authorizedDeviceIds.has(devId)) {
      throw new Error(`Unauthorized or unknown target device "${devId}" (CHAOS-009).`);
    }
  }

  const actionById = new Map(scenario.actions.map((a) => [a.actionId, a]));
  if (actionById.size !== scenario.actions.length) {
    throw new Error('Duplicate actionId detected in chaos scenario.');
  }

  const graph = new DependencyGraph();
  for (const action of scenario.actions) {
    for (const key of Object.keys(action.parameters)) {
      if (FORBIDDEN_DIFF_KEYS.has(key)) {
        throw new Error(`Forbidden prototype key "${key}" in action "${action.actionId}".`);
      }
    }
    if (!targetSet.has(action.targetDeviceId)) {
      throw new Error(
        `Action "${action.actionId}" targets device "${action.targetDeviceId}" outside scenario targets.`,
      );
    }
    if (!Number.isFinite(action.startOffsetMs) || action.startOffsetMs < 0) {
      throw new Error(`Action "${action.actionId}" has invalid negative startOffsetMs.`);
    }
    if (action.startOffsetMs > scenario.durationMs) {
      throw new Error(
        `Action "${action.actionId}" starts at ${action.startOffsetMs}ms beyond scenario duration ${scenario.durationMs}ms.`,
      );
    }
    if (
      action.durationMs !== null &&
      (!Number.isFinite(action.durationMs) || action.durationMs < 0)
    ) {
      throw new Error(`Action "${action.actionId}" has invalid durationMs.`);
    }
    graph.addVertex(action.actionId);
    for (const dep of action.dependsOn) {
      if (!actionById.has(dep)) {
        throw new Error(`Action "${action.actionId}" depends on unknown action "${dep}".`);
      }
      graph.addDependency(action.actionId, dep);
    }
  }

  const cycleCheck = graph.detectCycle();
  if (cycleCheck.hasCycle) {
    throw new Error(`Cyclic action dependency detected: ${cycleCheck.cycle.join(' -> ')}.`);
  }

  const sorted = topologicalSort(graph, (a, b) => {
    const aa = actionById.get(a);
    const bb = actionById.get(b);
    const da = aa?.startOffsetMs ?? 0;
    const db = bb?.startOffsetMs ?? 0;
    if (da !== db) return da - db;
    return a < b ? -1 : a > b ? 1 : 0;
  });

  if (sorted.hasCycle) {
    throw new Error(`Topological sort blocked by cycle: ${sorted.blockedByCycle.join(', ')}.`);
  }

  const orderedActions = sorted.ordered
    .map((id) => actionById.get(id))
    .filter((a): a is NonNullable<typeof a> => a !== undefined)
    .map((a) => ({ ...a, dependsOn: [...a.dependsOn], parameters: { ...a.parameters } }));

  const canonical = canonicalizeStateValue({
    actions: orderedActions,
    assertions: scenario.assertions,
    budget: scenario.budget,
    durationMs: scenario.durationMs,
    executionMode: scenario.executionMode,
    formatVersion: scenario.formatVersion,
    projectId: scenario.projectId,
    recoveryPolicy: scenario.recoveryPolicy,
    scenarioId: scenario.scenarioId,
    scenarioRevision: scenario.revision,
    seed: scenario.seed,
    targetDeviceIds: [...targetSet].sort(),
    workspaceId: scenario.workspaceId,
  });
  const planFingerprint = await sha256HexUtf8(`synclab.chaos-plan.v1\u0000${canonical}`);

  return {
    planId: `plan-${planFingerprint.slice(0, 12)}`,
    scenarioId: scenario.scenarioId,
    scenarioRevision: scenario.revision,
    workspaceId: scenario.workspaceId,
    projectId: scenario.projectId,
    planFingerprint,
    executionMode: scenario.executionMode,
    seed: scenario.seed,
    durationMs: scenario.durationMs,
    resolvedTargetIds: [...targetSet].sort(),
    orderedActions,
    assertions: scenario.assertions.map((a) => ({ ...a })),
    recoveryPolicy: { ...scenario.recoveryPolicy },
    budget: { ...scenario.budget },
    compiledAt: options.nowIso ?? new Date().toISOString(),
  };
}
