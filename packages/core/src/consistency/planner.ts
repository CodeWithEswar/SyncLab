import type { ConsistencyFinding, ReconciliationAction, ReconciliationPlan } from './contracts.js';

/**
 * Generates a conservative, typed reconciliation plan (`CONS-018`–`020`, `CONS-029`, `CONS-036`).
 * High-risk cases ALWAYS require explicit review and never blindly overwrite local databases.
 */
export function buildReconciliationPlan(input: {
  readonly planId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly verificationId: string;
  readonly findings: readonly ConsistencyFinding[];
  readonly createdAt?: string;
}): ReconciliationPlan {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const seenKinds = new Set<string>();
  const actions: ReconciliationAction[] = [];
  let requiresManualReview = false;

  for (const f of input.findings) {
    if (seenKinds.has(f.recommendedAction)) continue;
    seenKinds.add(f.recommendedAction);

    const isManual = !f.safeToAutoReconcile;
    if (isManual) requiresManualReview = true;

    const action = describeAction(
      `act-${actions.length + 1}`,
      f.recommendedAction,
      f.explanation,
      f.safeToAutoReconcile,
    );
    actions.push(action);
  }

  return {
    planId: input.planId,
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    basedOnVerificationId: input.verificationId,
    createdAt,
    requiresManualReview,
    actions,
  };
}

function describeAction(
  actionId: string,
  kind: ReconciliationAction['kind'],
  reason: string,
  safeAuto: boolean,
): ReconciliationAction {
  switch (kind) {
    case 'resume_incremental_pull':
      return {
        actionId,
        kind,
        requiredPermission: 'sync:pull',
        reason,
        preconditions: ['Valid session', 'Compatible protocol version', 'Active checkpoint'],
        expectedOutcome:
          'Applies missing authoritative changes incrementally without overwriting pending edits.',
        potentialImpact: 'Updates local shadow and clean records only.',
        safeAutoExecutable: safeAuto,
        targetService: 'PullSyncEngine',
      };
    case 'resume_pending_push':
      return {
        actionId,
        kind,
        requiredPermission: 'sync:push',
        reason,
        preconditions: ['Network available', 'Pending outbox entries preserved'],
        expectedOutcome: 'Uploads eligible offline operations through authoritative gateway.',
        potentialImpact: 'Advances authoritative revisions upon acceptance.',
        safeAutoExecutable: safeAuto,
        targetService: 'PushSyncEngine',
      };
    case 'reconcile_operation_receipts':
      return {
        actionId,
        kind,
        requiredPermission: 'sync:inspect-receipt',
        reason,
        preconditions: ['Unknown delivery outcome IDs available'],
        expectedOutcome:
          'Resolves lost acknowledgements against durable receipts without duplicating effects.',
        potentialImpact: 'Non-destructive reconciliation of queue state.',
        safeAutoExecutable: safeAuto,
        targetService: 'IdempotencyEngine',
      };
    case 'apply_compatible_crdt_merge':
      return {
        actionId,
        kind,
        requiredPermission: 'crdt:mutate',
        reason,
        preconditions: ['Matching CRDT type/version and record incarnation'],
        expectedOutcome: 'Converges internal CRDT state via semilattice merge without echoes.',
        potentialImpact: 'Preserves all concurrent valid updates.',
        safeAutoExecutable: safeAuto,
        targetService: 'CrdtTypeRegistry',
      };
    case 'resolve_conflict':
      return {
        actionId,
        kind,
        requiredPermission: 'conflicts:resolve',
        reason,
        preconditions: ['Conflict evidence persisted', 'Policy checks enabled'],
        expectedOutcome: 'Produces an auditable resolution receipt before advancing state.',
        potentialImpact: 'Requires policy validation or manual decision.',
        safeAutoExecutable: false,
        targetService: 'ConflictResolutionEngine',
      };
    case 'wait_for_pending_operations':
      return {
        actionId,
        kind,
        requiredPermission: 'consistency:read',
        reason,
        preconditions: ['Active operations currently in progress'],
        expectedOutcome: 'System reaches quiescence before reverification.',
        potentialImpact: 'None (read-only wait).',
        safeAutoExecutable: true,
        targetService: 'BidirectionalSyncCoordinator',
      };
    case 'investigate_integrity_violation':
    case 'bootstrap_authoritative_snapshot':
    case 'request_full_resynchronization':
    case 'refresh_authentication':
    case 'upgrade_protocol':
    case 'manual_review_required':
      return {
        actionId,
        kind,
        requiredPermission: 'consistency:reconcile',
        reason,
        preconditions: ['Explicit operator review and audit logging'],
        expectedOutcome: 'Resolves structural, schema, auth, or corruption blocker safely.',
        potentialImpact: 'High impact — automated overwrite prohibited (CONS-019, CONS-036).',
        safeAutoExecutable: false,
        targetService: 'CrashRecoveryEngine',
      };
  }
}
