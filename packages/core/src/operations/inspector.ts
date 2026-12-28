export type OperationLocalState = 'committed' | 'failed';
export type OperationDeliveryState =
  'queued' | 'in_flight' | 'waiting_retry' | 'outcome_unknown' | 'acknowledged' | 'dead_letter';
export type OperationAuthoritativeOutcome =
  'not_yet_verified' | 'accepted' | 'duplicate' | 'rejected' | 'conflicted';
export type OperationDependencyState = 'clear' | 'blocked';
export type OperationReceiptState = 'none' | 'lookup_pending' | 'available' | 'missing';

export interface OperationStateDimensions {
  readonly localMutation: OperationLocalState;
  readonly delivery: OperationDeliveryState;
  readonly authoritativeOutcome: OperationAuthoritativeOutcome;
  readonly dependency: OperationDependencyState;
  readonly receipt: OperationReceiptState;
  readonly conflictId: string | null;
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

/**
 * Deterministic, read-only trace projection preserving event identity and honest completeness (`OPS-021`, `OPS-022`).
 * Never fabricates missing server or transport spans.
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
    const tCmp = a.observedAt.localeCompare(b.observedAt);
    return tCmp !== 0 ? tCmp : a.eventId.localeCompare(b.eventId);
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
    localMutation: 'failed',
    delivery: 'queued',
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
