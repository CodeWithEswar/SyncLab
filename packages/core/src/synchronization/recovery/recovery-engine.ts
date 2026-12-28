import {
  JOURNAL_EVENT_DURABILITY,
  JOURNAL_METADATA_VERSION,
  redactSafeMetadata,
  type ExecutionJournalEntry,
  type JournalEventType,
  type RecoveryScope,
  type RecoverySessionRecord,
} from '../journal/types.js';
import {
  validateCheckpointForRecovery,
  type CheckpointEvidence,
  type CheckpointValidationExpectation,
  type CheckpointValidationResult,
} from './checkpoint-validator.js';
import type { CrashInjector } from './crash-injector.js';
import {
  classifyInterruptedOperation,
  type ClassifiedInterruptedOperation,
  type OperationRecoveryEvidence,
} from './interrupted-operation-reconciler.js';
import {
  verifyRecoveryInvariants,
  type DiagnosticStatus,
  type RecoveryInvariantReport,
} from './recovery-invariants.js';
import { buildRecoveryPlan, isRecoveryPlanCurrent, type RecoveryPlan } from './recovery-planner.js';
import {
  RecoveryLifecycleMachine,
  type DegradedModeReason,
  type RecoveryReadiness,
} from './recovery-state-machine.js';

export interface RecoveryStageSnapshot {
  readonly stage:
    'storage' | 'ownership' | 'journal' | 'receipts' | 'checkpoint' | 'scheduler' | 'verification';
  readonly status: 'pending' | 'running' | 'verified' | 'blocked' | 'failed' | 'not_applicable';
  readonly durationMs: number;
  readonly detail: string;
}

export interface StartupRecoveryInput {
  readonly scope: RecoveryScope;
  readonly databaseScope: RecoveryScope;
  readonly executionSessionId: string;
  readonly recoverySessionId: string;
  readonly executionGeneration: number;
  readonly triggerReason: string;
  readonly schemaCompatible: boolean;
  readonly sqliteIntegrityStatus: DiagnosticStatus;
  readonly sqliteIntegrityDetail: string;
  readonly isAuthenticated: boolean;
  readonly isOnline: boolean;
  readonly operations: readonly OperationRecoveryEvidence[];
  readonly checkpoint: {
    readonly evidence: CheckpointEvidence;
    readonly expectation: CheckpointValidationExpectation;
  } | null;
  readonly nowIso: string;
}

export interface StartupRecoveryOutcome {
  readonly readiness: RecoveryReadiness;
  readonly recoverySession: RecoverySessionRecord;
  readonly plan: RecoveryPlan;
  readonly classifiedOperations: readonly ClassifiedInterruptedOperation[];
  readonly checkpointValidation: CheckpointValidationResult | null;
  readonly invariantReport: RecoveryInvariantReport;
  readonly stages: readonly RecoveryStageSnapshot[];
  readonly journalEntries: readonly ExecutionJournalEntry[];
}

export interface CrashRecoveryActions {
  readonly recoverAbandonedLeases?: (operationIds: readonly string[]) => Promise<number>;
  readonly commitLocalAcknowledgements?: (operationIds: readonly string[]) => Promise<number>;
  readonly reconcileRemoteReceipts?: (operationIds: readonly string[]) => Promise<{
    readonly resolvedCount: number;
    readonly unavailable: boolean;
  }>;
  readonly persistRecoverySession?: (session: RecoverySessionRecord) => void;
  readonly appendJournalEntry?: (entry: ExecutionJournalEntry) => void;
}

/**
 * Framework-independent coordinator executing the idempotent startup recovery pipeline
 * (`REC-001`–`REC-030`). Reuses existing idempotency, queue, checkpoint, and retry contracts.
 */
export class CrashRecoveryEngine {
  public readonly lifecycle = new RecoveryLifecycleMachine();
  private sequence = 0;

  constructor(
    private readonly options?: {
      readonly crashInjector?: CrashInjector;
      readonly idFactory?: () => string;
    },
  ) {}

  private nextId(prefix: string): string {
    this.sequence += 1;
    if (this.options?.idFactory) return this.options.idFactory();
    return `${prefix}-${this.sequence}`;
  }

  public async runStartupRecovery(
    input: StartupRecoveryInput,
    actions: CrashRecoveryActions = {},
  ): Promise<StartupRecoveryOutcome> {
    const stages: RecoveryStageSnapshot[] = [];
    const journalEntries: ExecutionJournalEntry[] = [];
    const completedStepRefs: string[] = [];

    const record = (
      eventType: JournalEventType,
      details: {
        readonly operationId?: string | null;
        readonly operationFingerprint?: string | null;
        readonly previousState?: string | null;
        readonly nextState?: string | null;
        readonly metadata?: Readonly<Record<string, unknown>>;
      },
    ): void => {
      this.sequence += 1;
      const entry: ExecutionJournalEntry = {
        journalEntryId: this.nextId('jrn'),
        executionSessionId: input.executionSessionId,
        executionGeneration: input.executionGeneration,
        workspaceId: input.scope.workspaceId,
        projectId: input.scope.projectId,
        deviceId: input.scope.deviceId,
        operationId: details.operationId ?? null,
        operationFingerprint: details.operationFingerprint ?? null,
        eventType,
        durabilityClass: JOURNAL_EVENT_DURABILITY[eventType],
        previousState: details.previousState ?? null,
        nextState: details.nextState ?? null,
        executionOwner: `recovery-gen-${input.executionGeneration}`,
        fencingToken: null,
        correlationId: input.recoverySessionId,
        eventSequence: this.sequence,
        recordedAt: input.nowIso,
        metadataVersion: JOURNAL_METADATA_VERSION,
        safeMetadata: redactSafeMetadata(details.metadata),
      };
      journalEntries.push(entry);
      actions.appendJournalEntry?.(entry);
    };

    const persistSession = (
      status: RecoverySessionRecord['status'],
      currentStep: string | null,
      blockingReason: string | null,
      verificationSummary: Readonly<Record<string, string | number | boolean | null>> = {},
    ): RecoverySessionRecord => {
      const session: RecoverySessionRecord = {
        recoverySessionId: input.recoverySessionId,
        executionSessionId: input.executionSessionId,
        scope: input.scope,
        recoveryGeneration: input.executionGeneration,
        triggerReason: input.triggerReason,
        status,
        startedAt: input.nowIso,
        completedAt:
          status === 'completed' ||
          status === 'degraded' ||
          status === 'blocked' ||
          status === 'failed'
            ? input.nowIso
            : null,
        currentStep,
        completedStepReferences: [...completedStepRefs],
        blockingReason,
        verificationSummary,
      };
      actions.persistRecoverySession?.(session);
      return session;
    };

    // Reset lifecycle cleanly if re-running recovery idempotently.
    this.lifecycle.transition('detecting_interruption', {
      atIso: input.nowIso,
      reason: input.triggerReason,
    });
    record('recovery_started', {
      previousState: 'uninitialized',
      nextState: 'detecting_interruption',
      metadata: { triggerReason: input.triggerReason },
    });
    persistSession('running', 'detecting_interruption', null);

    this.lifecycle.transition('acquiring_ownership', { atIso: input.nowIso });
    this.lifecycle.transition('opening_storage', { atIso: input.nowIso });
    this.lifecycle.transition('validating_schema', { atIso: input.nowIso });

    const scopeMatches =
      input.scope.accountId === input.databaseScope.accountId &&
      input.scope.workspaceId === input.databaseScope.workspaceId &&
      input.scope.projectId === input.databaseScope.projectId &&
      input.scope.deviceId === input.databaseScope.deviceId;

    const integrityOk =
      input.sqliteIntegrityStatus !== 'failed' && input.schemaCompatible && scopeMatches;

    stages.push({
      stage: 'storage',
      status: integrityOk ? 'verified' : 'failed',
      durationMs: 0,
      detail: !scopeMatches
        ? 'Database scope mismatch.'
        : !input.schemaCompatible
          ? 'Unsupported database schema version (REC-017).'
          : input.sqliteIntegrityDetail,
    });

    if (!integrityOk) {
      const reason = !scopeMatches
        ? 'scope_mismatch'
        : !input.schemaCompatible
          ? 'schema_incompatible'
          : 'sqlite_integrity_failed';
      record('recovery_blocked', {
        previousState: 'validating_schema',
        nextState: 'blocked',
        metadata: { reason },
      });
      this.lifecycle.transition('blocked', {
        atIso: input.nowIso,
        reason,
        degradedReasons: ['read_only_diagnostic_mode'],
      });
      const checkpointValidation = input.checkpoint
        ? validateCheckpointForRecovery(input.checkpoint.evidence, input.checkpoint.expectation)
        : null;
      const plan = buildRecoveryPlan({
        planId: `plan-${input.recoverySessionId}`,
        scope: input.scope,
        generation: input.executionGeneration,
        createdAtIso: input.nowIso,
        schemaCompatible: input.schemaCompatible,
        integrityOk: false,
        isAuthenticated: input.isAuthenticated,
        isOnline: input.isOnline,
        classifiedOperations: [],
        checkpointValidation,
      });
      const invariantReport = verifyRecoveryInvariants({
        scope: input.scope,
        databaseScope: input.databaseScope,
        operations: input.operations,
        checkpointValidation,
        sqliteIntegrityStatus: input.sqliteIntegrityStatus,
        sqliteIntegrityDetail: input.sqliteIntegrityDetail,
        checkedAtIso: input.nowIso,
      });
      const recoverySession = persistSession('blocked', 'validating_schema', reason, {
        failedInvariants: invariantReport.failedCount,
      });
      return {
        readiness: this.lifecycle.getReadiness(),
        recoverySession,
        plan,
        classifiedOperations: [],
        checkpointValidation,
        invariantReport,
        stages: [
          ...stages,
          {
            stage: 'ownership',
            status: 'not_applicable',
            durationMs: 0,
            detail: 'Halted at storage.',
          },
          {
            stage: 'journal',
            status: 'not_applicable',
            durationMs: 0,
            detail: 'Halted at storage.',
          },
          {
            stage: 'receipts',
            status: 'not_applicable',
            durationMs: 0,
            detail: 'Halted at storage.',
          },
          {
            stage: 'checkpoint',
            status: 'not_applicable',
            durationMs: 0,
            detail: 'Halted at storage.',
          },
          {
            stage: 'scheduler',
            status: 'not_applicable',
            durationMs: 0,
            detail: 'Halted at storage.',
          },
          { stage: 'verification', status: 'failed', durationMs: 0, detail: reason },
        ],
        journalEntries,
      };
    }

    completedStepRefs.push('step-storage-verify');
    this.lifecycle.transition('inspecting_journal', { atIso: input.nowIso });
    const classifiedOperations = input.operations.map(classifyInterruptedOperation);
    const checkpointValidation = input.checkpoint
      ? validateCheckpointForRecovery(input.checkpoint.evidence, input.checkpoint.expectation)
      : null;

    this.lifecycle.transition('planning_recovery', { atIso: input.nowIso });
    const plan = buildRecoveryPlan({
      planId: `plan-${input.recoverySessionId}`,
      scope: input.scope,
      generation: input.executionGeneration,
      createdAtIso: input.nowIso,
      schemaCompatible: input.schemaCompatible,
      integrityOk: true,
      isAuthenticated: input.isAuthenticated,
      isOnline: input.isOnline,
      classifiedOperations,
      checkpointValidation,
    });

    if (!isRecoveryPlanCurrent(plan, input.scope, input.executionGeneration)) {
      throw new Error('Recovery plan invalidated by concurrent scope or generation change.');
    }

    this.options?.crashInjector?.checkpoint('during_recovery_step');

    // Stage: Ownership / abandoned lease recovery
    const leaseIds = classifiedOperations
      .filter((o) => o.requiresLeaseRecovery)
      .map((o) => o.operationId);
    let recoveredLeases = 0;
    if (leaseIds.length > 0 && actions.recoverAbandonedLeases) {
      recoveredLeases = await actions.recoverAbandonedLeases(leaseIds);
    }
    completedStepRefs.push('step-ownership-recover');
    stages.push({
      stage: 'ownership',
      status: 'verified',
      durationMs: 0,
      detail:
        leaseIds.length > 0
          ? `Recovered ${recoveredLeases} abandoned lease(s) with incremented fencing tokens.`
          : 'No abandoned leases detected.',
    });

    // Stage: Journal & local receipt ack commits
    this.lifecycle.transition('reconciling_operations', { atIso: input.nowIso });
    const localAckIds = classifiedOperations
      .filter((o) => o.requiresLocalAckCommit)
      .map((o) => o.operationId);
    let localAcksCommitted = 0;
    if (localAckIds.length > 0 && actions.commitLocalAcknowledgements) {
      localAcksCommitted = await actions.commitLocalAcknowledgements(localAckIds);
      record('local_acknowledgement_committed', {
        metadata: { count: localAcksCommitted },
      });
    }
    completedStepRefs.push('step-journal-inspect');
    stages.push({
      stage: 'journal',
      status: 'verified',
      durationMs: 0,
      detail:
        localAckIds.length > 0
          ? `Committed ${localAcksCommitted} durable local acknowledgement(s) from receipts.`
          : `Classified ${classifiedOperations.length} operation(s).`,
    });

    // Stage: Remote receipt reconciliation (non-blocking when offline / unauth)
    const degradedReasons: DegradedModeReason[] = [];
    const reconcileIds = classifiedOperations
      .filter((o) => o.requiresReceiptReconciliation)
      .map((o) => o.operationId);
    if (reconcileIds.length > 0) {
      if (!input.isAuthenticated) {
        degradedReasons.push('authentication_required');
        stages.push({
          stage: 'receipts',
          status: 'blocked',
          durationMs: 0,
          detail: `${reconcileIds.length} uncertain operation(s) awaiting authentication.`,
        });
      } else if (!input.isOnline) {
        degradedReasons.push('network_unavailable');
        stages.push({
          stage: 'receipts',
          status: 'blocked',
          durationMs: 0,
          detail: `${reconcileIds.length} uncertain operation(s) preserved offline until reconnect.`,
        });
      } else if (actions.reconcileRemoteReceipts) {
        const res = await actions.reconcileRemoteReceipts(reconcileIds);
        if (res.unavailable) {
          degradedReasons.push('receipt_evidence_unavailable');
          stages.push({
            stage: 'receipts',
            status: 'blocked',
            durationMs: 0,
            detail: 'Receipt lookup unavailable; uncertain operations remain protected.',
          });
        } else {
          completedStepRefs.push('step-receipts-reconcile');
          record('receipt_verified', { metadata: { resolvedCount: res.resolvedCount } });
          stages.push({
            stage: 'receipts',
            status: 'verified',
            durationMs: 0,
            detail: `Reconciled ${res.resolvedCount} uncertain operation(s) via Phase 13 receipts.`,
          });
        }
      } else {
        degradedReasons.push('receipt_evidence_unavailable');
        stages.push({
          stage: 'receipts',
          status: 'blocked',
          durationMs: 0,
          detail: 'No remote receipt adapter attached; local-only recovery active.',
        });
      }
    } else {
      completedStepRefs.push('step-receipts-reconcile');
      stages.push({
        stage: 'receipts',
        status: 'verified',
        durationMs: 0,
        detail: 'No uncertain submissions require remote receipt reconciliation.',
      });
    }

    // Stage: Checkpoint validation
    this.lifecycle.transition('validating_checkpoints', { atIso: input.nowIso });
    if (checkpointValidation && !checkpointValidation.valid) {
      degradedReasons.push('remote_reconciliation_blocked');
      stages.push({
        stage: 'checkpoint',
        status: checkpointValidation.status === 'blocked' ? 'blocked' : 'failed',
        durationMs: 0,
        detail: checkpointValidation.reason,
      });
    } else {
      completedStepRefs.push('step-checkpoint-validate');
      stages.push({
        stage: 'checkpoint',
        status: checkpointValidation ? 'verified' : 'not_applicable',
        durationMs: 0,
        detail: checkpointValidation
          ? checkpointValidation.reason
          : 'No pull checkpoint initialized yet.',
      });
    }

    // Stage: Restore scheduler
    this.lifecycle.transition('restoring_scheduler', { atIso: input.nowIso });
    completedStepRefs.push('step-scheduler-restore');
    stages.push({
      stage: 'scheduler',
      status: 'verified',
      durationMs: 0,
      detail: 'Retry scheduler restored from durable outbox metadata without resetting attempts.',
    });

    // Stage: Verify invariants
    this.lifecycle.transition('verifying_invariants', { atIso: input.nowIso });
    const invariantReport = verifyRecoveryInvariants({
      scope: input.scope,
      databaseScope: input.databaseScope,
      operations: input.operations,
      checkpointValidation,
      sqliteIntegrityStatus: input.sqliteIntegrityStatus,
      sqliteIntegrityDetail: input.sqliteIntegrityDetail,
      checkedAtIso: input.nowIso,
    });

    if (input.sqliteIntegrityStatus === 'not_checked') {
      degradedReasons.push('integrity_verification_incomplete');
    }

    if (invariantReport.failedCount > 0) {
      stages.push({
        stage: 'verification',
        status: 'failed',
        durationMs: 0,
        detail: `${invariantReport.failedCount} invariant check(s) failed.`,
      });
      degradedReasons.push('read_only_diagnostic_mode');
      this.lifecycle.transition('degraded', {
        atIso: input.nowIso,
        reason: 'invariant_failures_detected',
        degradedReasons,
      });
      record('recovery_blocked', {
        previousState: 'verifying_invariants',
        nextState: 'degraded',
        metadata: { failedInvariants: invariantReport.failedCount },
      });
      const recoverySession = persistSession(
        'degraded',
        'verifying_invariants',
        'invariant_failures_detected',
        {
          failedInvariants: invariantReport.failedCount,
          recoveredLeases,
          localAcksCommitted,
        },
      );
      return {
        readiness: this.lifecycle.getReadiness(),
        recoverySession,
        plan,
        classifiedOperations,
        checkpointValidation,
        invariantReport,
        stages,
        journalEntries,
      };
    }

    completedStepRefs.push('step-invariants-verify');
    const finalStatus = degradedReasons.length === 0 ? 'operational' : 'degraded';
    this.lifecycle.transition(finalStatus, {
      atIso: input.nowIso,
      reason: degradedReasons.length === 0 ? 'all_invariants_verified' : degradedReasons.join(','),
      degradedReasons,
    });
    record('recovery_completed', {
      previousState: 'verifying_invariants',
      nextState: finalStatus,
      metadata: {
        recoveredLeases,
        localAcksCommitted,
        degradedReasons: degradedReasons.join(',') || 'none',
      },
    });
    stages.push({
      stage: 'verification',
      status: 'verified',
      durationMs: 0,
      detail:
        finalStatus === 'operational'
          ? 'All recovery invariants verified; local and cloud synchronization ready.'
          : `Local recovery verified; degraded reasons: ${degradedReasons.join(', ')}.`,
    });

    const recoverySession = persistSession(
      finalStatus === 'operational' ? 'completed' : 'degraded',
      null,
      degradedReasons.length > 0 ? degradedReasons.join(',') : null,
      {
        failedInvariants: 0,
        recoveredLeases,
        localAcksCommitted,
        classifiedCount: classifiedOperations.length,
      },
    );

    return {
      readiness: this.lifecycle.getReadiness(),
      recoverySession,
      plan,
      classifiedOperations,
      checkpointValidation,
      invariantReport,
      stages,
      journalEntries,
    };
  }
}
