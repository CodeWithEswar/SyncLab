export const SCENARIO_FORMAT_VERSION = 1 as const;

export type ScenarioLifecycleState = 'draft' | 'validated' | 'published' | 'archived';
export type ExperimentExecutionMode = 'deterministic_simulation' | 'live_laboratory';

export type ExperimentLifecycleState =
  | 'created'
  | 'validating'
  | 'preflight-blocked'
  | 'capturing-baseline'
  | 'ready'
  | 'running'
  | 'pause-requested'
  | 'paused'
  | 'cancellation-requested'
  | 'recovering'
  | 'evaluating-assertions'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted'
  | 'recovery-required';

export type ExperimentActionKind =
  | 'network.apply-policy'
  | 'network.blackout'
  | 'network.restore'
  | 'network.set-latency'
  | 'network.set-loss'
  | 'network.set-duplication'
  | 'network.set-bandwidth'
  | 'clock.set-offset'
  | 'device.pause'
  | 'device.resume'
  | 'device.restart'
  | 'workload.create'
  | 'workload.update'
  | 'sync.request'
  | 'assertion.evaluate'
  | 'checkpoint.capture'
  | 'experiment.marker';

export interface ScenarioAction {
  readonly actionId: string;
  readonly kind: ExperimentActionKind;
  readonly targetDeviceId: string;
  readonly startOffsetMs: number;
  readonly durationMs: number | null;
  readonly dependsOn: readonly string[];
  readonly label: string;
  readonly parameters: Readonly<Record<string, string | number | boolean | null>>;
}

export type AssertionType =
  | 'no_duplicate_effects'
  | 'no_lost_transactions'
  | 'replica_convergence'
  | 'inventory_equals'
  | 'domain_non_negative'
  | 'fault_overlays_cleaned';

export type AssertionSeverity = 'critical' | 'required' | 'informational';
export type AssertionStatus = 'passed' | 'failed' | 'inconclusive' | 'blocked' | 'not-evaluated';
export type ExperimentVerdict = 'passed' | 'failed' | 'inconclusive' | 'blocked' | 'cancelled';

export interface AssertionDefinition {
  readonly assertionId: string;
  readonly type: AssertionType;
  readonly description: string;
  readonly severity: AssertionSeverity;
  readonly expectedValue: string | number | boolean | null;
}

export interface AssertionResult {
  readonly assertionId: string;
  readonly type: AssertionType;
  readonly severity: AssertionSeverity;
  readonly status: AssertionStatus;
  readonly expected: string;
  readonly actual: string;
  readonly reason: string;
  readonly evaluatedAt: string;
}

export interface ExperimentBudget {
  readonly maxActions: number;
  readonly maxOperations: number;
  readonly maxDurationMs: number;
  readonly maxTargetDevices: number;
}

export const DEFAULT_EXPERIMENT_BUDGET: ExperimentBudget = {
  maxActions: 50,
  maxOperations: 500,
  maxDurationMs: 300_000, // 5 minutes
  maxTargetDevices: 10,
};

export interface ExperimentRecoveryPolicy {
  readonly restoreExperimentFaults: boolean;
  readonly resumeEligibleDevices: boolean;
  readonly reconcileUnknownOutcomes: boolean;
  readonly requestSynchronization: boolean;
  readonly recoveryDeadlineMs: number;
}

export interface ChaosScenarioV1 {
  readonly scenarioId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly revision: number;
  readonly formatVersion: typeof SCENARIO_FORMAT_VERSION;
  readonly lifecycle: ScenarioLifecycleState;
  readonly name: string;
  readonly description: string;
  readonly hypothesis: string;
  readonly seed: string;
  readonly executionMode: ExperimentExecutionMode;
  readonly durationMs: number;
  readonly targetDeviceIds: readonly string[];
  readonly actions: readonly ScenarioAction[];
  readonly assertions: readonly AssertionDefinition[];
  readonly recoveryPolicy: ExperimentRecoveryPolicy;
  readonly budget: ExperimentBudget;
}

export interface CompiledExecutionPlan {
  readonly planId: string;
  readonly scenarioId: string;
  readonly scenarioRevision: number;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly planFingerprint: string;
  readonly executionMode: ExperimentExecutionMode;
  readonly seed: string;
  readonly durationMs: number;
  readonly resolvedTargetIds: readonly string[];
  readonly orderedActions: readonly ScenarioAction[];
  readonly assertions: readonly AssertionDefinition[];
  readonly recoveryPolicy: ExperimentRecoveryPolicy;
  readonly budget: ExperimentBudget;
  readonly compiledAt: string;
}

export interface ExperimentObservationEvidence {
  readonly coveredOperationCount: number | null;
  readonly authoritativeEffectCount: number | null;
  readonly lostTransactionCount: number | null;
  readonly replicasConverged: boolean | null;
  readonly finalInventoryValue: number | null;
  readonly remainingFaultOverlayCount: number | null;
}

export interface ExperimentReport {
  readonly runId: string;
  readonly scenarioId: string;
  readonly scenarioRevision: number;
  readonly scenarioName: string;
  readonly hypothesis: string;
  readonly executionMode: ExperimentExecutionMode;
  readonly seed: string;
  readonly planFingerprint: string;
  readonly lifecycle: ExperimentLifecycleState;
  readonly verdict: ExperimentVerdict;
  readonly executionGeneration: number;
  readonly executedActionIds: readonly string[];
  readonly cancelledActionIds: readonly string[];
  readonly assertionResults: readonly AssertionResult[];
  readonly startedAt: string;
  readonly completedAt: string;
  readonly limitationNote: string;
}
