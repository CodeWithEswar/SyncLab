import { computeExperimentVerdict, evaluateReliabilityAssertions } from './assertions.js';
import type {
  CompiledExecutionPlan,
  ExperimentObservationEvidence,
  ExperimentReport,
} from './contracts.js';
import { FaultOverlayRegistry } from './overlays.js';

interface ActiveReservation {
  readonly runId: string;
  readonly executionGeneration: number;
  readonly cancelled: boolean;
}

/**
 * Bounded experiment ownership & lifecycle coordinator (`CHAOS-022`–`025`, `CHAOS-032`).
 * Guarantees exclusive target device reservation so concurrent experiments cannot interfere.
 */
export class ChaosExperimentRunner {
  public readonly overlays = new FaultOverlayRegistry();
  private readonly deviceReservations = new Map<string, ActiveReservation>();
  private readonly generationByRun = new Map<string, number>();

  public reserveDevices(runId: string, deviceIds: readonly string[]): number {
    for (const d of deviceIds) {
      const existing = this.deviceReservations.get(d);
      if (existing && existing.runId !== runId) {
        throw new Error(
          `Target device "${d}" is already reserved by active experiment "${existing.runId}" (CHAOS-023).`,
        );
      }
    }
    const nextGen = (this.generationByRun.get(runId) ?? 0) + 1;
    this.generationByRun.set(runId, nextGen);
    for (const d of deviceIds) {
      this.deviceReservations.set(d, { runId, executionGeneration: nextGen, cancelled: false });
    }
    return nextGen;
  }

  public isGenerationCurrent(runId: string, generation: number): boolean {
    return this.generationByRun.get(runId) === generation;
  }

  /**
   * Emergency stop (`CHAOS-024`): invalidates execution generation, removes experiment-owned
   * fault overlays, releases reservations, and NEVER wipes databases or outboxes (`CHAOS-021`).
   */
  public emergencyStop(runId: string): {
    readonly removedOverlays: number;
    readonly releasedDevices: number;
    readonly nextGeneration: number;
  } {
    const nextGen = (this.generationByRun.get(runId) ?? 0) + 1;
    this.generationByRun.set(runId, nextGen);
    const removedOverlays = this.overlays.removeByRun(runId);
    let releasedDevices = 0;
    for (const [deviceId, res] of this.deviceReservations.entries()) {
      if (res.runId === runId) {
        this.deviceReservations.delete(deviceId);
        releasedDevices += 1;
      }
    }
    return { removedOverlays, releasedDevices, nextGeneration: nextGen };
  }

  public releaseRun(runId: string): void {
    this.overlays.removeByRun(runId);
    for (const [deviceId, res] of this.deviceReservations.entries()) {
      if (res.runId === runId) this.deviceReservations.delete(deviceId);
    }
  }

  public finalizeReport(input: {
    readonly runId: string;
    readonly scenarioName: string;
    readonly hypothesis: string;
    readonly plan: CompiledExecutionPlan;
    readonly executionGeneration: number;
    readonly executedActionIds: readonly string[];
    readonly cancelledActionIds: readonly string[];
    readonly evidence: ExperimentObservationEvidence;
    readonly cancelled: boolean;
    readonly startedAt: string;
    readonly completedAt?: string;
  }): ExperimentReport {
    const completedAt = input.completedAt ?? new Date().toISOString();
    const cleanedRemaining = this.overlays.countByRun(input.runId);
    const fullEvidence: ExperimentObservationEvidence = {
      ...input.evidence,
      remainingFaultOverlayCount: input.evidence.remainingFaultOverlayCount ?? cleanedRemaining,
    };

    const assertionResults = evaluateReliabilityAssertions(
      input.plan.assertions,
      fullEvidence,
      completedAt,
    );
    const verdict = computeExperimentVerdict(assertionResults, input.cancelled);

    return {
      runId: input.runId,
      scenarioId: input.plan.scenarioId,
      scenarioRevision: input.plan.scenarioRevision,
      scenarioName: input.scenarioName,
      hypothesis: input.hypothesis,
      executionMode: input.plan.executionMode,
      seed: input.plan.seed,
      planFingerprint: input.plan.planFingerprint,
      lifecycle: input.cancelled ? 'cancelled' : 'completed',
      verdict,
      executionGeneration: input.executionGeneration,
      executedActionIds: input.executedActionIds,
      cancelledActionIds: input.cancelledActionIds,
      assertionResults,
      startedAt: input.startedAt,
      completedAt,
      limitationNote:
        input.plan.executionMode === 'deterministic_simulation'
          ? 'Deterministic simulation evidence — NOT authoritative PostgreSQL commits (CHAOS-019).'
          : 'Live laboratory execution — real network timing may vary across runs (CHAOS-026).',
    };
  }
}
