export type JournalEventType =
  | 'session_started'
  | 'ownership_acquired'
  | 'operation_claimed'
  | 'submission_intent_recorded'
  | 'submission_attempt_started'
  | 'response_received'
  | 'outcome_unknown'
  | 'receipt_verified'
  | 'local_acknowledgement_committed'
  | 'pull_page_received'
  | 'remote_changes_committed'
  | 'checkpoint_committed'
  | 'retry_scheduled'
  | 'worker_interrupted'
  | 'ownership_released'
  | 'recovery_started'
  | 'recovery_step_completed'
  | 'recovery_blocked'
  | 'recovery_completed'
  | 'session_stopped';

export type JournalDurabilityClass = 'authoritative_durable' | 'observational_diagnostic';

/**
 * Explicit registry distinguishing durable state transitions from observational diagnostics
 * (`REC-003`). Submission intents and response receipts never prove durable remote or local commit.
 */
export const JOURNAL_EVENT_DURABILITY: Readonly<Record<JournalEventType, JournalDurabilityClass>> =
  {
    session_started: 'authoritative_durable',
    ownership_acquired: 'authoritative_durable',
    operation_claimed: 'authoritative_durable',
    submission_intent_recorded: 'authoritative_durable',
    submission_attempt_started: 'observational_diagnostic',
    response_received: 'observational_diagnostic',
    outcome_unknown: 'authoritative_durable',
    receipt_verified: 'authoritative_durable',
    local_acknowledgement_committed: 'authoritative_durable',
    pull_page_received: 'observational_diagnostic',
    remote_changes_committed: 'authoritative_durable',
    checkpoint_committed: 'authoritative_durable',
    retry_scheduled: 'authoritative_durable',
    worker_interrupted: 'observational_diagnostic',
    ownership_released: 'authoritative_durable',
    recovery_started: 'authoritative_durable',
    recovery_step_completed: 'authoritative_durable',
    recovery_blocked: 'authoritative_durable',
    recovery_completed: 'authoritative_durable',
    session_stopped: 'authoritative_durable',
  };

export const JOURNAL_METADATA_VERSION = 1;

export interface RecoveryScope {
  readonly accountId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
}

export interface ExecutionJournalEntry {
  readonly journalEntryId: string;
  readonly executionSessionId: string;
  readonly executionGeneration: number;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly operationId: string | null;
  readonly operationFingerprint: string | null;
  readonly eventType: JournalEventType;
  readonly durabilityClass: JournalDurabilityClass;
  readonly previousState: string | null;
  readonly nextState: string | null;
  readonly executionOwner: string | null;
  readonly fencingToken: number | null;
  readonly correlationId: string | null;
  readonly eventSequence: number;
  readonly recordedAt: string;
  readonly metadataVersion: number;
  readonly safeMetadata: Readonly<Record<string, string | number | boolean | null>>;
}

export type ExecutionShutdownState = 'active' | 'clean' | 'interrupted_detected';

export interface ExecutionSessionRecord {
  readonly sessionId: string;
  readonly executionGeneration: number;
  readonly databaseScope: string;
  readonly runtimeType: 'browser' | 'node' | 'worker' | 'test';
  readonly startedAt: string;
  readonly lastHeartbeatAt: string;
  readonly shutdownState: ExecutionShutdownState;
  readonly lastDurableTransition: string | null;
  readonly endedAt: string | null;
}

export type RecoverySessionStatus =
  'running' | 'completed' | 'degraded' | 'blocked' | 'failed' | 'interrupted';

export interface RecoverySessionRecord {
  readonly recoverySessionId: string;
  readonly executionSessionId: string;
  readonly scope: RecoveryScope;
  readonly recoveryGeneration: number;
  readonly triggerReason: string;
  readonly status: RecoverySessionStatus;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly currentStep: string | null;
  readonly completedStepReferences: readonly string[];
  readonly blockingReason: string | null;
  readonly verificationSummary: Readonly<Record<string, string | number | boolean | null>>;
}

export interface JournalRetentionPolicy {
  readonly maxAgeMs: number;
  readonly maxEntriesPerDevice: number;
  readonly autoDeleteEnabled: boolean;
}

export const DEFAULT_JOURNAL_RETENTION_POLICY: JournalRetentionPolicy = {
  maxAgeMs: 30 * 24 * 60 * 60 * 1000, // 30 days
  maxEntriesPerDevice: 50_000,
  autoDeleteEnabled: false,
};

const SENSITIVE_KEY_PATTERN =
  /token|secret|password|authorization|cookie|credential|api[-_]?key|payload|header/i;

/**
 * Strips sensitive keys and non-primitive payloads before persisting safe recovery metadata
 * (`REC-024`). Never stores raw credentials, auth headers, or private operation payloads.
 */
export function redactSafeMetadata(
  raw: Readonly<Record<string, unknown>> | undefined,
): Readonly<Record<string, string | number | boolean | null>> {
  if (!raw) return {};
  const result: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      result[key] = '[redacted]';
      continue;
    }
    if (typeof value === 'string') {
      result[key] = value.length > 256 ? `${value.slice(0, 256)}…` : value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = value;
    } else if (typeof value === 'boolean' || value === null) {
      result[key] = value;
    } else {
      result[key] = '[omitted]';
    }
  }
  return result;
}

/**
 * Determines whether a journal entry may be considered for bounded cleanup (`REC-025`).
 * Evidence linked to unresolved operations or active recovery sessions is NEVER eligible.
 */
export function isJournalEntryEligibleForPruning(
  entry: ExecutionJournalEntry,
  options: {
    readonly nowMs: number;
    readonly policy: JournalRetentionPolicy;
    readonly unresolvedOperationIds: ReadonlySet<string>;
    readonly activeSessionIds: ReadonlySet<string>;
  },
): boolean {
  if (entry.operationId && options.unresolvedOperationIds.has(entry.operationId)) {
    return false;
  }
  if (options.activeSessionIds.has(entry.executionSessionId)) {
    return false;
  }
  const recordedMs = Date.parse(entry.recordedAt);
  if (!Number.isFinite(recordedMs)) return false;
  return options.nowMs - recordedMs >= options.policy.maxAgeMs;
}
