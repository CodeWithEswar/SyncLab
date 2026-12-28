import type { RecoveryScope } from '../journal/types.js';
import type { ClassifiedInterruptedOperation } from './interrupted-operation-reconciler.js';
import type { CheckpointValidationResult } from './checkpoint-validator.js';

export type RecoveryCapability =
  | 'local_storage'
  | 'execution_ownership'
  | 'journal_read'
  | 'receipt_reconciliation'
  | 'checkpoint_validation'
  | 'scheduler_restore'
  | 'remote_network'
  | 'authenticated_session';

export interface RecoveryStep {
  readonly id: string;
  readonly stage:
    'storage' | 'ownership' | 'journal' | 'receipts' | 'checkpoint' | 'scheduler' | 'verification';
  readonly description: string;
  readonly preconditions: readonly string[];
  readonly requiredPermission: string;
  readonly requiresOwnership: boolean;
  readonly requiredEvidence: string;
  readonly expectedResult: string;
  readonly verificationProcedure: string;
  readonly failureBehavior: 'block' | 'degrade_remote' | 'degrade_local' | 'fail';
  readonly idempotent: boolean;
  readonly targetOperationIds: readonly string[];
}

export interface RecoveryBlocker {
  readonly code:
    | 'AUTH_REQUIRED'
    | 'NETWORK_UNAVAILABLE'
    | 'SCHEMA_INCOMPATIBLE'
    | 'CORRUPTION_DETECTED'
    | 'CHECKPOINT_INCONSISTENT'
    | 'INTEGRITY_INCONSISTENT'
    | 'SCOPE_MISMATCH'
    | 'GENERATION_STALE';
  readonly message: string;
  readonly affectsLocalWrites: boolean;
  readonly affectsCloudSync: boolean;
}

export interface RecoveryPlan {
  readonly id: string;
  readonly scope: RecoveryScope;
  readonly generation: number;
  readonly steps: readonly RecoveryStep[];
  readonly requiredCapabilities: readonly RecoveryCapability[];
  readonly blockingReasons: readonly RecoveryBlocker[];
  readonly createdAtIso: string;
}

export interface BuildRecoveryPlanInput {
  readonly planId: string;
  readonly scope: RecoveryScope;
  readonly generation: number;
  readonly createdAtIso: string;
  readonly schemaCompatible: boolean;
  readonly integrityOk: boolean;
  readonly isAuthenticated: boolean;
  readonly isOnline: boolean;
  readonly classifiedOperations: readonly ClassifiedInterruptedOperation[];
  readonly checkpointValidation: CheckpointValidationResult | null;
}

/**
 * Deterministic, framework-independent recovery planner (`REC-008`, `REC-020`–`REC-023`).
 * Revalidate scope and execution generation before executing any generated plan.
 */
export function buildRecoveryPlan(input: BuildRecoveryPlanInput): RecoveryPlan {
  const blockingReasons: RecoveryBlocker[] = [];
  const steps: RecoveryStep[] = [];
  const requiredCapabilities = new Set<RecoveryCapability>([
    'local_storage',
    'execution_ownership',
    'journal_read',
    'scheduler_restore',
  ]);

  if (!input.schemaCompatible) {
    blockingReasons.push({
      code: 'SCHEMA_INCOMPATIBLE',
      message: 'Local database schema version is incompatible with this runtime (REC-017).',
      affectsLocalWrites: true,
      affectsCloudSync: true,
    });
  }

  if (!input.integrityOk) {
    blockingReasons.push({
      code: 'CORRUPTION_DETECTED',
      message: 'Local database integrity check failed; writes halted safely (REC-016).',
      affectsLocalWrites: true,
      affectsCloudSync: true,
    });
  }

  steps.push({
    id: 'step-storage-verify',
    stage: 'storage',
    description: 'Verify database identity, schema compatibility, and integrity status.',
    preconditions: ['database_handle_open'],
    requiredPermission: 'reliability:run-diagnostics',
    requiresOwnership: false,
    requiredEvidence: 'local_metadata + PRAGMA user_version',
    expectedResult: 'Scope matches active identity/workspace and schema is supported.',
    verificationProcedure: 'Check local_metadata scope equality and schema version ceiling.',
    failureBehavior: 'block',
    idempotent: true,
    targetOperationIds: [],
  });

  const leaseRecoveryOps = input.classifiedOperations
    .filter((o) => o.requiresLeaseRecovery)
    .map((o) => o.operationId);

  steps.push({
    id: 'step-ownership-recover',
    stage: 'ownership',
    description:
      leaseRecoveryOps.length > 0
        ? `Recover ${leaseRecoveryOps.length} abandoned execution lease(s) and advance fencing token.`
        : 'Confirm execution ownership and fencing generation.',
    preconditions: ['step-storage-verify'],
    requiredPermission: 'reliability:resume-recovery',
    requiresOwnership: true,
    requiredEvidence: 'local_leases + local_fencing_state',
    expectedResult: 'Active lease owned by current execution generation with monotonic fence.',
    verificationProcedure: 'Verify stale fencing tokens are rejected at transition boundaries.',
    failureBehavior: 'block',
    idempotent: true,
    targetOperationIds: leaseRecoveryOps,
  });

  const pendingAckOps = input.classifiedOperations
    .filter((o) => o.requiresLocalAckCommit)
    .map((o) => o.operationId);
  const inconsistentOps = input.classifiedOperations
    .filter((o) => o.classification === 'integrity_inconsistent')
    .map((o) => o.operationId);

  if (inconsistentOps.length > 0) {
    blockingReasons.push({
      code: 'INTEGRITY_INCONSISTENT',
      message: `${inconsistentOps.length} operation(s) have inconsistent durable evidence.`,
      affectsLocalWrites: false,
      affectsCloudSync: true,
    });
  }

  steps.push({
    id: 'step-journal-inspect',
    stage: 'journal',
    description:
      pendingAckOps.length > 0
        ? `Commit ${pendingAckOps.length} verified receipt acknowledgement(s) locally.`
        : 'Inspect execution journal and classify interrupted operations.',
    preconditions: ['step-ownership-recover'],
    requiredPermission: 'reliability:inspect-journal',
    requiresOwnership: true,
    requiredEvidence: 'local_execution_journal + local_operation_receipts',
    expectedResult: 'Locally evidenced receipts committed atomically without duplicate effects.',
    verificationProcedure: 'Confirm outbox status matches applied receipt evidence.',
    failureBehavior: inconsistentOps.length > 0 ? 'block' : 'degrade_remote',
    idempotent: true,
    targetOperationIds: pendingAckOps,
  });

  const reconcileOps = input.classifiedOperations
    .filter((o) => o.requiresReceiptReconciliation)
    .map((o) => o.operationId);

  if (reconcileOps.length > 0) {
    requiredCapabilities.add('receipt_reconciliation');
    requiredCapabilities.add('remote_network');
    requiredCapabilities.add('authenticated_session');
    if (!input.isAuthenticated) {
      blockingReasons.push({
        code: 'AUTH_REQUIRED',
        message: 'Authentication required to reconcile possibly-submitted operations.',
        affectsLocalWrites: false,
        affectsCloudSync: true,
      });
    } else if (!input.isOnline) {
      blockingReasons.push({
        code: 'NETWORK_UNAVAILABLE',
        message: 'Network unavailable; uncertain operations preserved safely until reconnect.',
        affectsLocalWrites: false,
        affectsCloudSync: true,
      });
    }
  }

  steps.push({
    id: 'step-receipts-reconcile',
    stage: 'receipts',
    description:
      reconcileOps.length > 0
        ? `Reconcile ${reconcileOps.length} possibly-submitted operation(s) via Phase 13 idempotency receipts.`
        : 'No uncertain remote submissions require receipt reconciliation.',
    preconditions: ['step-journal-inspect'],
    requiredPermission: 'reliability:reconcile-operation',
    requiresOwnership: true,
    requiredEvidence: 'authoritative operation_receipts lookup',
    expectedResult: 'Uncertain operations retain immutable identity and resolve via receipts.',
    verificationProcedure: 'Verify zero new operation IDs generated for unresolved operations.',
    failureBehavior: 'degrade_remote',
    idempotent: true,
    targetOperationIds: reconcileOps,
  });

  if (input.checkpointValidation && !input.checkpointValidation.valid) {
    blockingReasons.push({
      code: 'CHECKPOINT_INCONSISTENT',
      message: input.checkpointValidation.reason,
      affectsLocalWrites: false,
      affectsCloudSync: true,
    });
  }

  steps.push({
    id: 'step-checkpoint-validate',
    stage: 'checkpoint',
    description: 'Validate pull checkpoint scope, monotonicity, and durable application.',
    preconditions: ['step-journal-inspect'],
    requiredPermission: 'reliability:run-diagnostics',
    requiresOwnership: false,
    requiredEvidence: 'local_sync_checkpoints + local_inbox',
    expectedResult: 'Pull checkpoint verified without silent reset.',
    verificationProcedure: 'Confirm checkpoint cursor does not exceed durable applied sequence.',
    failureBehavior: 'degrade_remote',
    idempotent: true,
    targetOperationIds: [],
  });

  const schedulableOps = input.classifiedOperations
    .filter((o) => o.safeToSchedule)
    .map((o) => o.operationId);

  steps.push({
    id: 'step-scheduler-restore',
    stage: 'scheduler',
    description: `Restore retry scheduler state for ${schedulableOps.length} eligible operation(s) preserving attempt counts.`,
    preconditions: ['step-checkpoint-validate'],
    requiredPermission: 'reliability:resume-recovery',
    requiresOwnership: true,
    requiredEvidence: 'local_outbox retry metadata',
    expectedResult: 'Durable attempt counts and next_eligible_at preserved with bounded jitter.',
    verificationProcedure: 'Verify overdue queues do not bypass jitter or retry budgets.',
    failureBehavior: 'degrade_local',
    idempotent: true,
    targetOperationIds: schedulableOps,
  });

  steps.push({
    id: 'step-invariants-verify',
    stage: 'verification',
    description: 'Verify application-level recovery invariants before publishing readiness.',
    preconditions: ['step-scheduler-restore'],
    requiredPermission: 'reliability:run-diagnostics',
    requiresOwnership: false,
    requiredEvidence: 'recovery invariant report',
    expectedResult: 'Local and cloud readiness statuses published honestly.',
    verificationProcedure:
      'Assert zero unresolved P0 integrity violations before operational state.',
    failureBehavior: 'degrade_local',
    idempotent: true,
    targetOperationIds: [],
  });

  return {
    id: input.planId,
    scope: input.scope,
    generation: input.generation,
    steps,
    requiredCapabilities: [...requiredCapabilities],
    blockingReasons,
    createdAtIso: input.createdAtIso,
  };
}

/**
 * Guards against executing a stale recovery plan after account, workspace, project,
 * device, or execution generation changes (`REC-020`, `REC-021`).
 */
export function isRecoveryPlanCurrent(
  plan: RecoveryPlan,
  activeScope: RecoveryScope,
  activeGeneration: number,
): boolean {
  return (
    plan.generation === activeGeneration &&
    plan.scope.accountId === activeScope.accountId &&
    plan.scope.workspaceId === activeScope.workspaceId &&
    plan.scope.projectId === activeScope.projectId &&
    plan.scope.deviceId === activeScope.deviceId
  );
}
