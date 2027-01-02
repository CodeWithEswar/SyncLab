export type OperationLocalState = 'not_created' | 'committed' | 'failed';
export type OperationDeliveryState =
  | 'not_queued'
  | 'queued'
  | 'in_flight'
  | 'waiting_retry'
  | 'outcome_unknown'
  | 'acknowledged'
  | 'dead_letter';
export type OperationAuthoritativeOutcome =
  'not_yet_verified' | 'accepted' | 'duplicate' | 'rejected' | 'conflicted';
export type OperationDependencyState = 'clear' | 'blocked';
export type OperationReceiptState = 'none' | 'lookup_pending' | 'available' | 'missing';

export type DerivedOperationStatus =
  | 'not_created'
  | 'pending'
  | 'queued'
  | 'processing'
  | 'awaiting_ack'
  | 'retry_scheduled'
  | 'acknowledged'
  | 'conflicted'
  | 'failed'
  | 'dead_letter'
  | 'recovery_required';

export interface OperationStateDimensions {
  readonly localMutation: OperationLocalState;
  readonly delivery: OperationDeliveryState;
  readonly authoritativeOutcome: OperationAuthoritativeOutcome;
  readonly dependency: OperationDependencyState;
  readonly receipt: OperationReceiptState;
  readonly conflictId: string | null;
}

/**
 * Validates state-dimension invariants so contradictory states (e.g. `not_created` + `queued`
 * or `failed` + `acknowledged`) are explicitly caught (`OPS-003`).
 */
export function validateOperationStateInvariants(
  dimensions: OperationStateDimensions,
): readonly string[] {
  const issues: string[] = [];
  if (dimensions.localMutation === 'not_created' && dimensions.delivery !== 'not_queued') {
    issues.push('Uncreated operation cannot have an active delivery state.');
  }
  if (dimensions.localMutation === 'failed' && dimensions.delivery === 'acknowledged') {
    issues.push('Failed local mutation cannot be marked acknowledged.');
  }
  if (
    dimensions.delivery === 'acknowledged' &&
    dimensions.authoritativeOutcome === 'not_yet_verified'
  ) {
    issues.push('Acknowledged operation must carry a verified authoritative outcome.');
  }
  if (dimensions.authoritativeOutcome === 'conflicted' && !dimensions.conflictId) {
    issues.push('Conflicted operation should reference a conflict identifier.');
  }
  return issues;
}

/**
 * Single centralized status derivation used across inspector lists, KPIs, and detail sheets (`OPS-003`).
 */
export function deriveOperationStatus(dimensions: OperationStateDimensions): DerivedOperationStatus {
  if (dimensions.localMutation === 'not_created') return 'not_created';
  if (dimensions.authoritativeOutcome === 'conflicted') return 'conflicted';
  if (dimensions.delivery === 'dead_letter') return 'dead_letter';
  if (dimensions.authoritativeOutcome === 'rejected') return 'failed';
  if (dimensions.localMutation === 'failed') return 'failed';
  if (
    dimensions.delivery === 'acknowledged' &&
    (dimensions.authoritativeOutcome === 'accepted' ||
      dimensions.authoritativeOutcome === 'duplicate')
  ) {
    return 'acknowledged';
  }
  if (dimensions.delivery === 'outcome_unknown') {
    return dimensions.receipt === 'available' ? 'recovery_required' : 'awaiting_ack';
  }
  if (dimensions.delivery === 'waiting_retry') return 'retry_scheduled';
  if (dimensions.delivery === 'in_flight') return 'processing';
  if (dimensions.delivery === 'queued') return 'queued';
  return 'pending';
}

export type OperationBlockerKind =
  | 'missing_predecessor_ack'
  | 'unknown_predecessor_outcome'
  | 'unresolved_conflict'
  | 'retry_eligibility'
  | 'circuit_breaker_open'
  | 'offline_transport'
  | 'invalid_schema'
  | 'expired_authorization'
  | 'lease_contention'
  | 'recovery_in_progress'
  | 'domain_constraint'
  | 'unsupported_protocol'
  | 'storage_failure';

export interface OperationTraceEvent {
  readonly eventId: string;
  readonly operationId: string;
  readonly attemptId: string | null;
  readonly batchId: string | null;
  readonly correlationId: string | null;
  readonly category:
    | 'mutation'
    | 'outbox'
    | 'lease'
    | 'transport'
    | 'receipt'
    | 'reconciliation'
    | 'checkpoint'
    | 'conflict';
  readonly source: 'device' | 'transport' | 'server' | 'database';
  readonly message: string;
  readonly durability: 'durable' | 'transient_observation';
  readonly observedAt: string;
  readonly durationMs: number | null;
}

export type TraceCompleteness =
  'complete-for-recorded-boundary' | 'partial' | 'unavailable' | 'redacted';

export interface OperationTraceProjection {
  readonly operationId: string;
  readonly completeness: TraceCompleteness;
  readonly eventCount: number;
  readonly events: readonly OperationTraceEvent[];
  readonly totalObservedDurationMs: number;
  readonly missingSegments: readonly string[];
}

const ALLOWED_DIAGNOSTIC_HEADERS = new Set([
  'content-type',
  'content-length',
  'x-request-id',
  'x-correlation-id',
  'x-sync-protocol',
  'retry-after',
  'cache-control',
]);

const SENSITIVE_KEY_PATTERN =
  /(authorization|cookie|token|secret|password|service_role|api[_-]?key|credential|ssn|email)/i;

/**
 * Allowlist-first HTTP header sanitizer for request/response inspection (`OPS-017`, `OPS-018`).
 * Never exposes Authorization, Cookies, API keys, or bearer tokens.
 */
export function redactDiagnosticHeaders(
  headers: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string>> {
  const safe: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(headers)) {
    const key = rawKey.toLowerCase();
    if (ALLOWED_DIAGNOSTIC_HEADERS.has(key) && rawValue !== undefined) {
      safe[key] = rawValue;
    } else {
      safe[key] = '[REDACTED]';
    }
  }
  return safe;
}

/**
 * Deeply redacts sensitive keys inside inspected JSON payloads without mutating inputs (`OPS-018`).
 */
export function redactDiagnosticPayload(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[TRUNCATED_DEPTH]';
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => redactDiagnosticPayload(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactDiagnosticPayload(v, depth + 1);
    }
  }
  return out;
}

const TRACE_CATEGORY_ORDER: Readonly<Record<OperationTraceEvent['category'], number>> = {
  mutation: 0,
  outbox: 1,
  lease: 2,
  transport: 3,
  receipt: 4,
  conflict: 5,
  reconciliation: 6,
  checkpoint: 7,
};

/**
 * Deterministic, read-only trace projection preserving event identity and honest completeness (`OPS-021`, `OPS-022`).
 * Orders strictly by observed timestamp; when two events share the exact same timestamp, uses lifecycle category
 * order purely for deterministic display without fabricating causal timestamps or missing spans.
 */
export function projectOperationTrace(
  operationId: string,
  events: readonly OperationTraceEvent[],
  options: { readonly redacted?: boolean } = {},
): OperationTraceProjection {
  if (options.redacted) {
    return {
      operationId,
      completeness: 'redacted',
      eventCount: 0,
      events: [],
      totalObservedDurationMs: 0,
      missingSegments: ['Trace details redacted under current authorization policy.'],
    };
  }

  const dedup = new Map<string, OperationTraceEvent>();
  for (const ev of events) {
    if (ev.operationId === operationId && !dedup.has(ev.eventId)) {
      dedup.set(ev.eventId, ev);
    }
  }
  const sorted = [...dedup.values()].sort((a, b) => {
    const aMs = Date.parse(a.observedAt);
    const bMs = Date.parse(b.observedAt);
    if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
      return aMs - bMs;
    }
    const tCmp = a.observedAt.localeCompare(b.observedAt);
    if (tCmp !== 0) return tCmp;
    const cCmp = TRACE_CATEGORY_ORDER[a.category] - TRACE_CATEGORY_ORDER[b.category];
    return cCmp !== 0 ? cCmp : a.eventId.localeCompare(b.eventId);
  });

  if (sorted.length === 0) {
    return {
      operationId,
      completeness: 'unavailable',
      eventCount: 0,
      events: [],
      totalObservedDurationMs: 0,
      missingSegments: ['No recorded trace events exist for this operation.'],
    };
  }

  const hasMutation = sorted.some((e) => e.category === 'mutation' || e.category === 'outbox');
  const hasReceipt = sorted.some((e) => e.category === 'receipt');
  const missingSegments: string[] = [];
  if (!hasMutation) missingSegments.push('Local mutation/outbox origin event not recorded.');
  if (!hasReceipt) missingSegments.push('Authoritative receipt observation not recorded.');

  let totalObservedDurationMs = 0;
  for (const ev of sorted) {
    if (ev.durationMs !== null && Number.isFinite(ev.durationMs) && ev.durationMs >= 0) {
      totalObservedDurationMs += ev.durationMs;
    }
  }

  return {
    operationId,
    completeness: missingSegments.length === 0 ? 'complete-for-recorded-boundary' : 'partial',
    eventCount: sorted.length,
    events: sorted,
    totalObservedDurationMs,
    missingSegments,
  };
}

export type DeadLetterRecoveryAction =
  | 'reconcile_receipt'
  | 'resume_same_operation'
  | 'resolve_conflict'
  | 'create_linked_correction'
  | 'manual_investigation';

export type OperationRecoveryFailureKind =
  | 'unknown_outcome'
  | 'transient_exhausted'
  | 'conflict'
  | 'invalid_payload'
  | 'domain_constraint';

export type RecoveryEligibilityState =
  | 'not_required'
  | 'pending_delivery'
  | 'reconciliation_required'
  | 'retry_eligible'
  | 'conflict_resolution'
  | 'correction_required'
  | 'dead_letter'
  | 'unavailable';

export interface RecoveryEligibilityInput {
  readonly operationId: string;
  readonly dimensions: OperationStateDimensions;
  readonly authorized: boolean;
  readonly hasReceiptLookup: boolean;
  readonly projectActive?: boolean;
  readonly storageAvailable?: boolean;
  readonly leaseOwnedByAnother?: boolean;
  readonly retryEligible?: boolean;
  readonly failureKind?: OperationRecoveryFailureKind | null;
  readonly errorCode?: string | null;
}

export interface RecoveryEligibilityResult {
  readonly operationId: string;
  readonly state: RecoveryEligibilityState;
  readonly label: string;
  readonly summary: string;
  readonly eligibilityLabel: string;
  readonly preservesOriginalEnvelope: true;
  readonly generatesNewOperationId: boolean;
  readonly eligibleActions: readonly DeadLetterRecoveryAction[];
  readonly blockedReasons: readonly string[];
  readonly technicalNote: string;
}

export function formatRecoveryActionLabel(action: DeadLetterRecoveryAction): string {
  switch (action) {
    case 'reconcile_receipt':
      return 'Reconcile receipt';
    case 'resume_same_operation':
      return 'Resume operation';
    case 'resolve_conflict':
      return 'Resolve conflict';
    case 'create_linked_correction':
      return 'Create linked correction';
    case 'manual_investigation':
      return 'Manual investigation';
  }
}

export function formatOperationDimensionLabel(value: string): string {
  switch (value) {
    case 'not_created':
      return 'Not created';
    case 'not_queued':
      return 'Not queued';
    case 'committed':
      return 'Committed';
    case 'failed':
      return 'Failed';
    case 'queued':
      return 'Queued';
    case 'in_flight':
      return 'In flight';
    case 'waiting_retry':
      return 'Waiting for retry';
    case 'outcome_unknown':
      return 'Outcome unknown';
    case 'acknowledged':
      return 'Acknowledged';
    case 'dead_letter':
      return 'Dead letter';
    case 'not_yet_verified':
      return 'Not yet verified';
    case 'accepted':
      return 'Accepted';
    case 'duplicate':
      return 'Duplicate';
    case 'rejected':
      return 'Rejected';
    case 'conflicted':
      return 'Conflicted';
    case 'clear':
      return 'Clear';
    case 'blocked':
      return 'Blocked';
    case 'none':
      return 'None recorded';
    case 'lookup_pending':
      return 'Lookup pending';
    case 'available':
      return 'Available';
    case 'missing':
      return 'Missing';
    default:
      return value;
  }
}

export function formatTraceCompletenessLabel(completeness: TraceCompleteness): string {
  switch (completeness) {
    case 'complete-for-recorded-boundary':
      return 'Complete (recorded boundary)';
    case 'partial':
      return 'Partial trace';
    case 'unavailable':
      return 'Unavailable';
    case 'redacted':
      return 'Redacted';
  }
}

/**
 * Centralized domain-level recovery eligibility evaluator consumed by both UI and API surfaces.
 * Prevents healthy/acknowledged or normal pending operations from exposing dead-letter actions,
 * while strictly enforcing immutable envelopes and original operation identity (`OPS-001`–`012`).
 */
export function evaluateOperationRecoveryEligibility(
  input: RecoveryEligibilityInput,
): RecoveryEligibilityResult {
  const projectActive = input.projectActive ?? true;
  const storageAvailable = input.storageAvailable ?? true;
  const leaseOwnedByAnother = input.leaseOwnedByAnother ?? false;
  const { dimensions } = input;

  // 1. Completed / fully acknowledged lifecycle — never expose recovery actions.
  if (
    dimensions.localMutation === 'committed' &&
    dimensions.delivery === 'acknowledged' &&
    (dimensions.authoritativeOutcome === 'accepted' ||
      dimensions.authoritativeOutcome === 'duplicate')
  ) {
    return {
      operationId: input.operationId,
      state: 'not_required',
      label: 'No recovery required',
      summary: 'The operation has completed its required synchronization lifecycle.',
      eligibilityLabel: 'Not required',
      preservesOriginalEnvelope: true,
      generatesNewOperationId: false,
      eligibleActions: [],
      blockedReasons: [],
      technicalNote:
        'Operation envelope remains immutable and retains its original operation ID (OPS-001, OPS-002, OPS-010).',
    };
  }

  // 2. Unavailable observations or local storage offline.
  if (dimensions.localMutation === 'not_created' || !storageAvailable) {
    const blockedReasons: string[] = [];
    if (dimensions.localMutation === 'not_created') {
      blockedReasons.push('No durable local mutation has been created for this operation yet.');
    }
    if (!storageAvailable) {
      blockedReasons.push('Required storage observations are currently unavailable.');
    }
    return {
      operationId: input.operationId,
      state: 'unavailable',
      label: 'Recovery status unavailable',
      summary: 'Required operation observations are missing. Do not assume recovery is safe.',
      eligibilityLabel: 'Unavailable',
      preservesOriginalEnvelope: true,
      generatesNewOperationId: false,
      eligibleActions: [],
      blockedReasons,
      technicalNote:
        'Verify durable persistence and receipt state before issuing any recovery command (OPS-007, OPS-008).',
    };
  }

  // 3. Normal queued or in-flight delivery is not a recovery failure.
  if (
    (dimensions.delivery === 'queued' || dimensions.delivery === 'in_flight') &&
    dimensions.authoritativeOutcome === 'not_yet_verified'
  ) {
    return {
      operationId: input.operationId,
      state: 'pending_delivery',
      label: 'Normal delivery in progress',
      summary:
        dimensions.delivery === 'in_flight'
          ? 'This operation is currently being processed. No recovery action is needed.'
          : 'This operation is awaiting normal synchronization delivery.',
      eligibilityLabel: 'Not required',
      preservesOriginalEnvelope: true,
      generatesNewOperationId: false,
      eligibleActions: [],
      blockedReasons: leaseOwnedByAnother
        ? ['Operation is currently leased by another active worker (OPS-015).']
        : [],
      technicalNote:
        'Normal delivery preserves queue scheduling, dependencies, and lease ownership (OPS-014, OPS-015).',
    };
  }

  // 4. Authoritative conflict requires Conflict Studio resolution.
  if (dimensions.authoritativeOutcome === 'conflicted') {
    const blockedReasons: string[] = [];
    if (!input.authorized) {
      blockedReasons.push('You do not have permission to resolve conflicts in this project.');
    } else if (!projectActive) {
      blockedReasons.push('Project must be active before resolving conflicts.');
    } else {
      blockedReasons.push('Conflicts must be resolved in Conflict Studio.');
    }
    return {
      operationId: input.operationId,
      state: 'conflict_resolution',
      label: 'Conflict resolution required',
      summary:
        'The server detected a concurrent update conflict. The original operation remains immutable.',
      eligibilityLabel: input.authorized && projectActive ? 'Conflict Studio' : 'Restricted',
      preservesOriginalEnvelope: true,
      generatesNewOperationId: false,
      eligibleActions:
        input.authorized && projectActive ? ['resolve_conflict', 'manual_investigation'] : [],
      blockedReasons,
      technicalNote: 'Original conflicted operation stays immutable for audit history (OPS-011).',
    };
  }

  // 5. Unknown outcome / lost acknowledgement requires receipt reconciliation.
  if (dimensions.delivery === 'outcome_unknown') {
    const plan = planDeadLetterRecovery({
      operationId: input.operationId,
      failureKind: 'unknown_outcome',
      authorized: input.authorized && projectActive,
      hasReceiptLookup: input.hasReceiptLookup,
    });
    const extraBlocks: string[] = [];
    if (!projectActive) extraBlocks.push('Project is archived or inactive.');
    if (leaseOwnedByAnother) {
      extraBlocks.push('Another worker currently holds the active lease (OPS-015).');
    }
    const eligibleActions = leaseOwnedByAnother
      ? plan.eligibleActions.filter((a) => a === 'manual_investigation')
      : plan.eligibleActions;

    return {
      operationId: input.operationId,
      state: 'reconciliation_required',
      label:
        dimensions.receipt === 'available'
          ? 'Receipt ready to apply'
          : 'Reconciliation required',
      summary:
        dimensions.receipt === 'available'
          ? 'An authoritative receipt exists. Reconcile and apply it locally without duplicating the effect.'
          : 'The authoritative commit outcome is unknown. Reconcile the original receipt before retrying.',
      eligibilityLabel: eligibleActions.includes('reconcile_receipt')
        ? 'Eligible'
        : input.authorized
          ? 'Manual review'
          : 'Restricted',
      preservesOriginalEnvelope: true,
      generatesNewOperationId: false,
      eligibleActions,
      blockedReasons: [...plan.blockedReasons, ...extraBlocks],
      technicalNote: plan.notice,
    };
  }

  // 6. Retry scheduled / waiting retry.
  if (dimensions.delivery === 'waiting_retry') {
    const canRetry =
      input.authorized &&
      projectActive &&
      !leaseOwnedByAnother &&
      (input.retryEligible ?? true);
    const blockedReasons: string[] = [];
    if (!input.authorized) {
      blockedReasons.push('You do not have permission to execute recovery actions.');
    }
    if (!projectActive) blockedReasons.push('Project is archived or inactive.');
    if (leaseOwnedByAnother) {
      blockedReasons.push('Another worker currently holds the active lease (OPS-015).');
    }
    if (input.retryEligible === false) {
      blockedReasons.push('Retry policy currently disallows immediate retry (OPS-009).');
    }
    return {
      operationId: input.operationId,
      state: 'retry_eligible',
      label: canRetry ? 'Retry eligible' : 'Retry waiting',
      summary: canRetry
        ? 'A retryable failure occurred. Resuming must preserve the exact original operation identity.'
        : 'Automatic retry is waiting on policy, lease ownership, or authorization checks.',
      eligibilityLabel: canRetry ? 'Eligible' : 'Blocked',
      preservesOriginalEnvelope: true,
      generatesNewOperationId: false,
      eligibleActions: canRetry
        ? input.hasReceiptLookup
          ? ['resume_same_operation', 'reconcile_receipt']
          : ['resume_same_operation']
        : [],
      blockedReasons,
      technicalNote: 'Retries must reuse the exact original operation ID (OPS-002, OPS-009, OPS-010).',
    };
  }

  // 7. Rejected / permanent domain failure requires linked correction.
  if (dimensions.authoritativeOutcome === 'rejected') {
    const failureKind: OperationRecoveryFailureKind =
      input.failureKind === 'domain_constraint' ? 'domain_constraint' : 'invalid_payload';
    const plan = planDeadLetterRecovery({
      operationId: input.operationId,
      failureKind,
      authorized: input.authorized && projectActive,
      hasReceiptLookup: input.hasReceiptLookup,
    });
    return {
      operationId: input.operationId,
      state: 'correction_required',
      label: 'Linked correction required',
      summary: input.errorCode
        ? `Rejected with ${input.errorCode}. Preserve this record and issue a new linked correction if needed.`
        : 'This operation was permanently rejected. It cannot be modified or retried under the same key.',
      eligibilityLabel:
        input.authorized && projectActive ? 'New linked operation' : 'Restricted',
      preservesOriginalEnvelope: true,
      generatesNewOperationId: true,
      eligibleActions: plan.eligibleActions,
      blockedReasons: [
        ...plan.blockedReasons,
        ...(!projectActive ? ['Project is archived or inactive.'] : []),
      ],
      technicalNote: plan.notice,
    };
  }

  // 8. Dead-letter operation.
  if (dimensions.delivery === 'dead_letter') {
    const failureKind: OperationRecoveryFailureKind = input.failureKind ?? 'transient_exhausted';
    const plan = planDeadLetterRecovery({
      operationId: input.operationId,
      failureKind,
      authorized: input.authorized && projectActive,
      hasReceiptLookup: input.hasReceiptLookup,
    });
    const extraBlocks: string[] = [];
    if (!projectActive) extraBlocks.push('Project is archived or inactive.');
    if (leaseOwnedByAnother) {
      extraBlocks.push('Another worker currently holds the active lease (OPS-015).');
    }
    const eligibleActions = leaseOwnedByAnother
      ? plan.eligibleActions.filter((a) => a === 'manual_investigation')
      : plan.eligibleActions;

    return {
      operationId: input.operationId,
      state: 'dead_letter',
      label: 'Dead-letter review required',
      summary:
        failureKind === 'transient_exhausted'
          ? 'Automatic retries are exhausted. Review before resuming with the original operation identity.'
          : 'This operation requires authorized dead-letter recovery planning.',
      eligibilityLabel: eligibleActions.length > 0 ? 'Eligible' : 'Restricted',
      preservesOriginalEnvelope: true,
      generatesNewOperationId: plan.generatesNewOperationId,
      eligibleActions,
      blockedReasons: [...plan.blockedReasons, ...extraBlocks],
      technicalNote: plan.notice,
    };
  }

  // 9. Local failure or unverified partial state.
  return {
    operationId: input.operationId,
    state: 'unavailable',
    label: 'Manual review required',
    summary:
      dimensions.localMutation === 'failed'
        ? 'The local mutation did not commit durably. Verify storage health before retrying.'
        : 'Current operation observations are insufficient to determine safe recovery actions.',
    eligibilityLabel: 'Unavailable',
    preservesOriginalEnvelope: true,
    generatesNewOperationId: false,
    eligibleActions: input.authorized ? ['manual_investigation'] : [],
    blockedReasons: input.authorized ? [] : ['Authorization required for recovery planning.'],
    technicalNote:
      'Never fabricate healthy status or assume rollback without verified evidence (OPS-006, OPS-007).',
  };
}

export interface DeadLetterRecoveryPlan {
  readonly operationId: string;
  readonly preservesOriginalEnvelope: true;
  readonly generatesNewOperationId: boolean;
  readonly eligibleActions: readonly DeadLetterRecoveryAction[];
  readonly blockedReasons: readonly string[];
  readonly notice: string;
}

/**
 * Read-only dead-letter recovery planner enforcing immutable operation identity (`OPS-010`–`012`).
 */
export function planDeadLetterRecovery(input: {
  readonly operationId: string;
  readonly failureKind:
    | 'unknown_outcome'
    | 'transient_exhausted'
    | 'conflict'
    | 'invalid_payload'
    | 'domain_constraint';
  readonly authorized: boolean;
  readonly hasReceiptLookup: boolean;
}): DeadLetterRecoveryPlan {
  if (!input.authorized) {
    return {
      operationId: input.operationId,
      preservesOriginalEnvelope: true,
      generatesNewOperationId: false,
      eligibleActions: [],
      blockedReasons: ['Caller lacks operations:preview-recovery / execute-recovery permission.'],
      notice: 'Authorization required before recovery planning.',
    };
  }

  switch (input.failureKind) {
    case 'unknown_outcome':
      return {
        operationId: input.operationId,
        preservesOriginalEnvelope: true,
        generatesNewOperationId: false,
        eligibleActions: input.hasReceiptLookup
          ? ['reconcile_receipt', 'manual_investigation']
          : ['manual_investigation'],
        blockedReasons: input.hasReceiptLookup
          ? []
          : ['Receipt lookup unavailable; do not invent a replacement operation (OPS-007).'],
        notice: 'Reconcile receipt before retrying; timeout never proves rollback (OPS-006).',
      };
    case 'transient_exhausted':
      return {
        operationId: input.operationId,
        preservesOriginalEnvelope: true,
        generatesNewOperationId: false,
        eligibleActions: ['resume_same_operation', 'reconcile_receipt'],
        blockedReasons: [],
        notice: 'Retries must reuse the exact original operationId (OPS-002, OPS-010).',
      };
    case 'conflict':
      return {
        operationId: input.operationId,
        preservesOriginalEnvelope: true,
        generatesNewOperationId: false,
        eligibleActions: ['resolve_conflict', 'manual_investigation'],
        blockedReasons: ['Conflict must be resolved in Conflict Studio (Phase 18/26).'],
        notice: 'Original rejected/conflicted operation remains immutable.',
      };
    case 'invalid_payload':
    case 'domain_constraint':
      return {
        operationId: input.operationId,
        preservesOriginalEnvelope: true,
        generatesNewOperationId: true,
        eligibleActions: ['create_linked_correction', 'manual_investigation'],
        blockedReasons: [
          'Cannot mutate payload under original idempotency key (OPS-011, OPS-012).',
        ],
        notice: 'Create a NEW linked operation preserving original failure evidence.',
      };
  }
}

/**
 * Bounded ring buffer for nonessential diagnostic events (`OPS-025`, `OPS-029`).
 * Never holds required idempotency receipts or active queue items.
 */
export class BoundedDiagnosticRingBuffer<T> {
  private readonly items: T[] = [];
  private droppedCount = 0;

  constructor(private readonly capacity = 500) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new Error('Ring buffer capacity must be an integer >= 1.');
    }
  }

  public push(item: T): void {
    if (this.items.length >= this.capacity) {
      this.items.shift();
      this.droppedCount += 1;
    }
    this.items.push(item);
  }

  public snapshot(): readonly T[] {
    return [...this.items];
  }

  public getDroppedCount(): number {
    return this.droppedCount;
  }

  public getCapacity(): number {
    return this.capacity;
  }
}

export interface Op8f21LifecycleState {
  readonly step:
    'not_created' | 'local_persisted' | 'dispatched_lost_ack' | 'reconciled' | 'receipt_applied';
  readonly serverInventory: number;
  readonly pushAttempts: number;
  readonly serverEffects: number;
  readonly eventLog: readonly string[];
  readonly dimensions: OperationStateDimensions;
}

/**
 * Educational state model for Operation `op_8f21` (Device Alpha · Sell 10 units)
 * demonstrating lost-acknowledgement recovery with exactly ONE server effect.
 */
export const OP_8F21_INITIAL_STATE: Op8f21LifecycleState = {
  step: 'not_created',
  serverInventory: 100,
  pushAttempts: 0,
  serverEffects: 0,
  eventLog: ['01 · Initial authoritative inventory: 100 units'],
  dimensions: {
    localMutation: 'not_created',
    delivery: 'not_queued',
    authoritativeOutcome: 'not_yet_verified',
    dependency: 'clear',
    receipt: 'none',
    conflictId: null,
  },
};

export function advanceOp8f21Demo(
  state: Op8f21LifecycleState,
  action: 'persist' | 'dispatch' | 'reconcile' | 'apply_receipt',
): Op8f21LifecycleState {
  if (action === 'persist' && state.step === 'not_created') {
    return {
      ...state,
      step: 'local_persisted',
      eventLog: [
        ...state.eventLog,
        '02 · Local SQLite transaction committed op_8f21 (-10) + outbox entry atomically',
      ],
      dimensions: {
        localMutation: 'committed',
        delivery: 'queued',
        authoritativeOutcome: 'not_yet_verified',
        dependency: 'clear',
        receipt: 'none',
        conflictId: null,
      },
    };
  }
  if (action === 'dispatch' && state.step === 'local_persisted') {
    return {
      step: 'dispatched_lost_ack',
      serverInventory: 90,
      pushAttempts: 1,
      serverEffects: 1,
      eventLog: [
        ...state.eventLog,
        '03 · Dispatched op_8f21 -> server committed (90 units), HTTP response LOST (outcome unknown!)',
      ],
      dimensions: {
        localMutation: 'committed',
        delivery: 'outcome_unknown',
        authoritativeOutcome: 'not_yet_verified',
        dependency: 'blocked',
        receipt: 'lookup_pending',
        conflictId: null,
      },
    };
  }
  if (action === 'reconcile' && state.step === 'dispatched_lost_ack') {
    return {
      ...state,
      step: 'reconciled',
      pushAttempts: 2, // lookup/replay same op_8f21 — serverEffects stays 1!
      serverEffects: 1,
      eventLog: [
        ...state.eventLog,
        '04 · Reconciled lost ack via op_8f21 receipt lookup (status: duplicate, 1 server effect preserved)',
      ],
      dimensions: {
        localMutation: 'committed',
        delivery: 'outcome_unknown',
        authoritativeOutcome: 'duplicate',
        dependency: 'blocked',
        receipt: 'available',
        conflictId: null,
      },
    };
  }
  if (action === 'apply_receipt' && state.step === 'reconciled') {
    return {
      ...state,
      step: 'receipt_applied',
      eventLog: [
        ...state.eventLog,
        '05 · Receipt applied locally -> queue finalized, server inventory = 90, server effects = 1',
      ],
      dimensions: {
        localMutation: 'committed',
        delivery: 'acknowledged',
        authoritativeOutcome: 'accepted',
        dependency: 'clear',
        receipt: 'available',
        conflictId: null,
      },
    };
  }
  return state;
}
