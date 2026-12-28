export interface SchedulerClock {
  now(): number;
  monotonicNow(): number;
}

export const SYSTEM_SCHEDULER_CLOCK: SchedulerClock = {
  now: () => Date.now(),
  monotonicNow: () => performance.now(),
};

export type FailureClassificationCode =
  | 'network_unavailable'
  | 'network_timeout'
  | 'connection_reset'
  | 'dns_failure'
  | 'rate_limited'
  | 'server_unavailable'
  | 'temporary_server_error'
  | 'database_contention'
  | 'authentication_required'
  | 'authorization_denied'
  | 'validation_failed'
  | 'schema_incompatible'
  | 'revision_conflict'
  | 'identity_mismatch'
  | 'dependency_blocked'
  | 'operation_outcome_unknown'
  | 'integrity_failure'
  | 'cancelled';

export interface FailureClassification {
  readonly code: FailureClassificationCode;
  readonly retryable: boolean;
  readonly consumesAttemptBudget: boolean;
  readonly recordsCircuitFailure: boolean;
  readonly uncertainOutcome: boolean;
  readonly requiresManualIntervention: boolean;
  readonly safeMessage: string;
}

const CLASSIFICATION_TABLE: Readonly<Record<FailureClassificationCode, FailureClassification>> = {
  network_unavailable: {
    code: 'network_unavailable',
    retryable: true,
    consumesAttemptBudget: false, // RET-018: offline wait does not consume network budget
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: false,
    safeMessage: 'Network is unavailable; operation remains queued until connectivity returns.',
  },
  network_timeout: {
    code: 'network_timeout',
    retryable: true,
    consumesAttemptBudget: true,
    recordsCircuitFailure: true,
    uncertainOutcome: true, // RET-004: timeout does not prove server rollback
    requiresManualIntervention: false,
    safeMessage: 'Request timed out; authoritative outcome must be reconciled via idempotency.',
  },
  connection_reset: {
    code: 'connection_reset',
    retryable: true,
    consumesAttemptBudget: true,
    recordsCircuitFailure: true,
    uncertainOutcome: true,
    requiresManualIntervention: false,
    safeMessage: 'Connection was reset during delivery; verifying receipt before replaying.',
  },
  dns_failure: {
    code: 'dns_failure',
    retryable: true,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: false,
    safeMessage: 'Unable to resolve API host; waiting for connectivity.',
  },
  rate_limited: {
    code: 'rate_limited',
    retryable: true,
    consumesAttemptBudget: true,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: false,
    safeMessage: 'API rate limit reached; honoring Retry-After backoff.',
  },
  server_unavailable: {
    code: 'server_unavailable',
    retryable: true,
    consumesAttemptBudget: true,
    recordsCircuitFailure: true,
    uncertainOutcome: false,
    requiresManualIntervention: false,
    safeMessage: 'Service temporarily unavailable; retry scheduled with backoff.',
  },
  temporary_server_error: {
    code: 'temporary_server_error',
    retryable: true,
    consumesAttemptBudget: true,
    recordsCircuitFailure: true,
    uncertainOutcome: true,
    requiresManualIntervention: false,
    safeMessage: 'Temporary server error; reconciling outcome safely.',
  },
  database_contention: {
    code: 'database_contention',
    retryable: true,
    consumesAttemptBudget: true,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: false,
    safeMessage: 'Transient database lock contention; retrying with jitter.',
  },
  authentication_required: {
    code: 'authentication_required',
    retryable: false,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: true,
    safeMessage: 'Authentication expired; sign in to resume synchronization.',
  },
  authorization_denied: {
    code: 'authorization_denied',
    retryable: false,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: true,
    safeMessage: 'Permission denied; retrying will not bypass authorization.',
  },
  validation_failed: {
    code: 'validation_failed',
    retryable: false,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: true,
    safeMessage: 'Operation failed validation and cannot be automatically retried.',
  },
  schema_incompatible: {
    code: 'schema_incompatible',
    retryable: false,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: true,
    safeMessage: 'Schema version is incompatible; upgrade client or resolve migration.',
  },
  revision_conflict: {
    code: 'revision_conflict',
    retryable: false,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: true,
    safeMessage: 'Authoritative revision conflict detected; manual inspection required.',
  },
  identity_mismatch: {
    code: 'identity_mismatch',
    retryable: false,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: true,
    safeMessage: 'Operation identity was reused with different immutable content.',
  },
  dependency_blocked: {
    code: 'dependency_blocked',
    retryable: true,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: false,
    safeMessage: 'Waiting for predecessor operation to reach applied status.',
  },
  operation_outcome_unknown: {
    code: 'operation_outcome_unknown',
    retryable: true,
    consumesAttemptBudget: true,
    recordsCircuitFailure: true,
    uncertainOutcome: true,
    requiresManualIntervention: false,
    safeMessage: 'Delivery outcome is unknown; verify receipt before retrying.',
  },
  integrity_failure: {
    code: 'integrity_failure',
    retryable: false,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: true,
    safeMessage: 'Data integrity error halted execution safely.',
  },
  cancelled: {
    code: 'cancelled',
    retryable: false,
    consumesAttemptBudget: false,
    recordsCircuitFailure: false,
    uncertainOutcome: false,
    requiresManualIntervention: false,
    safeMessage: 'Execution was cancelled.',
  },
};

export function getFailureClassification(code: FailureClassificationCode): FailureClassification {
  return CLASSIFICATION_TABLE[code];
}

export function classifyStructuredErrorCode(errorCode: string): FailureClassification {
  switch (errorCode) {
    case 'NETWORK_OFFLINE':
      return CLASSIFICATION_TABLE.network_unavailable;
    case 'REQUEST_TIMEOUT':
      return CLASSIFICATION_TABLE.network_timeout;
    case 'RATE_LIMITED':
    case 'HTTP_429':
      return CLASSIFICATION_TABLE.rate_limited;
    case 'AUTH_REQUIRED':
    case 'HTTP_401':
      return CLASSIFICATION_TABLE.authentication_required;
    case 'ACCESS_DENIED':
    case 'HTTP_403':
      return CLASSIFICATION_TABLE.authorization_denied;
    case 'OPERATION_ID_REUSED':
      return CLASSIFICATION_TABLE.identity_mismatch;
    case 'REVISION_CONFLICT':
      return CLASSIFICATION_TABLE.revision_conflict;
    case 'DEPENDENCY_BLOCKED':
      return CLASSIFICATION_TABLE.dependency_blocked;
    case 'SCHEMA_VERSION_UNSUPPORTED':
      return CLASSIFICATION_TABLE.schema_incompatible;
    case 'RESPONSE_LOST':
    case 'RESPONSE_LOST_AFTER_COMMIT':
    case 'RESPONSE_INVALID_JSON':
    case 'RESPONSE_SCHEMA_INVALID':
      return CLASSIFICATION_TABLE.operation_outcome_unknown;
    case 'SERIALIZATION_FAILURE':
    case 'DEADLOCK_DETECTED':
      return CLASSIFICATION_TABLE.database_contention;
    case 'HTTP_502':
    case 'HTTP_503':
    case 'HTTP_504':
    case 'SERVICE_UNAVAILABLE':
    case 'SYNC_UNAVAILABLE':
      return CLASSIFICATION_TABLE.server_unavailable;
    case 'HTTP_500':
      return CLASSIFICATION_TABLE.temporary_server_error;
    case 'REQUEST_ABORTED':
      return CLASSIFICATION_TABLE.cancelled;
    case 'VALIDATION_ERROR':
    case 'INVALID_MESSAGE':
      return CLASSIFICATION_TABLE.validation_failed;
    default:
      return CLASSIFICATION_TABLE.operation_outcome_unknown;
  }
}
