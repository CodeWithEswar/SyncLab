import type { ExecutionJournalEntry } from '../journal/types.js';

export type InterruptedOperationClassification =
  | 'not_submitted'
  | 'possibly_submitted'
  | 'authoritatively_applied'
  | 'authoritatively_rejected'
  | 'local_acknowledgement_pending'
  | 'dependency_blocked'
  | 'retry_scheduled'
  | 'ownership_abandoned'
  | 'integrity_inconsistent'
  | 'recovery_required';

export interface OperationRecoveryEvidence {
  readonly operationId: string;
  readonly fingerprint: string;
  readonly outboxStatus:
    | 'pending'
    | 'claimed'
    | 'in_flight'
    | 'acknowledged'
    | 'retry_waiting'
    | 'outcome_unknown'
    | 'conflict'
    | 'rejected'
    | 'dead_letter';
  readonly predecessorOperationId: string | null;
  readonly predecessorAcknowledged: boolean;
  readonly claimOwner: string | null;
  readonly leaseExpired: boolean;
  readonly fencingToken: number;
  readonly localReceipt: {
    readonly receiptId: string | null;
    readonly outcome:
      | 'applied'
      | 'duplicate'
      | 'conflict'
      | 'rejected'
      | 'retryable'
      | 'dependency_blocked'
      | 'unknown';
    readonly fingerprintMatches: boolean;
    readonly appliedToQueue: boolean;
  } | null;
  readonly journalEntries: readonly ExecutionJournalEntry[];
}

export interface ClassifiedInterruptedOperation {
  readonly operationId: string;
  readonly fingerprint: string;
  readonly classification: InterruptedOperationClassification;
  readonly requiresReceiptReconciliation: boolean;
  readonly requiresLocalAckCommit: boolean;
  readonly requiresLeaseRecovery: boolean;
  readonly safeToSchedule: boolean;
  readonly reason: string;
}

const VALID_SHA256 = /^[a-f0-9]{64}$/;

/**
 * Conservatively classifies interrupted operations using durable outbox, receipt, and
 * execution-journal evidence (`REC-004`–`REC-007`). Never assumes `not_submitted` merely
 * because the journal lacks a `submission_attempt_started` event when an operation is
 * `in_flight` or `outcome_unknown`.
 */
export function classifyInterruptedOperation(
  evidence: OperationRecoveryEvidence,
): ClassifiedInterruptedOperation {
  const base = {
    operationId: evidence.operationId,
    fingerprint: evidence.fingerprint,
  };

  if (!VALID_SHA256.test(evidence.fingerprint)) {
    return {
      ...base,
      classification: 'integrity_inconsistent',
      requiresReceiptReconciliation: false,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: false,
      safeToSchedule: false,
      reason: 'Stored operation fingerprint is missing or malformed SHA-256 hex.',
    };
  }

  if (evidence.localReceipt && !evidence.localReceipt.fingerprintMatches) {
    return {
      ...base,
      classification: 'integrity_inconsistent',
      requiresReceiptReconciliation: false,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: false,
      safeToSchedule: false,
      reason: 'Durable receipt fingerprint conflicts with local immutable operation fingerprint.',
    };
  }

  if (evidence.localReceipt) {
    const { outcome, appliedToQueue } = evidence.localReceipt;
    if (outcome === 'applied' || outcome === 'duplicate') {
      if (!appliedToQueue || evidence.outboxStatus !== 'acknowledged') {
        return {
          ...base,
          classification: 'local_acknowledgement_pending',
          requiresReceiptReconciliation: false,
          requiresLocalAckCommit: true,
          requiresLeaseRecovery: evidence.leaseExpired && evidence.claimOwner !== null,
          safeToSchedule: false,
          reason:
            'Authoritative receipt exists locally but outbox acknowledgement was not committed.',
        };
      }
      return {
        ...base,
        classification: 'authoritatively_applied',
        requiresReceiptReconciliation: false,
        requiresLocalAckCommit: false,
        requiresLeaseRecovery: false,
        safeToSchedule: false,
        reason: 'Operation has durable authoritative receipt and committed local acknowledgement.',
      };
    }

    if (outcome === 'rejected' || outcome === 'conflict') {
      return {
        ...base,
        classification: 'authoritatively_rejected',
        requiresReceiptReconciliation: false,
        requiresLocalAckCommit: !appliedToQueue,
        requiresLeaseRecovery: false,
        safeToSchedule: false,
        reason: `Authoritative receipt recorded terminal outcome "${outcome}".`,
      };
    }
  }

  if (evidence.outboxStatus === 'acknowledged') {
    return {
      ...base,
      classification: 'integrity_inconsistent',
      requiresReceiptReconciliation: true,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: false,
      safeToSchedule: false,
      reason: 'Outbox marks operation acknowledged without supporting durable receipt evidence.',
    };
  }

  if (evidence.predecessorOperationId && !evidence.predecessorAcknowledged) {
    return {
      ...base,
      classification: 'dependency_blocked',
      requiresReceiptReconciliation: false,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: evidence.leaseExpired && evidence.claimOwner !== null,
      safeToSchedule: false,
      reason: `Blocked awaiting acknowledgement of predecessor ${evidence.predecessorOperationId}.`,
    };
  }

  const sawSubmissionEvidence = evidence.journalEntries.some(
    (entry) =>
      entry.eventType === 'submission_intent_recorded' ||
      entry.eventType === 'submission_attempt_started' ||
      entry.eventType === 'outcome_unknown' ||
      entry.eventType === 'response_received',
  );

  if (evidence.outboxStatus === 'outcome_unknown' || evidence.outboxStatus === 'in_flight') {
    return {
      ...base,
      classification: 'possibly_submitted',
      requiresReceiptReconciliation: true,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: evidence.leaseExpired && evidence.claimOwner !== null,
      safeToSchedule: false,
      reason:
        'Operation crossed into flight or unknown outcome; reconcile receipt before any replay.',
    };
  }

  if (evidence.outboxStatus === 'claimed') {
    if (sawSubmissionEvidence) {
      return {
        ...base,
        classification: 'possibly_submitted',
        requiresReceiptReconciliation: true,
        requiresLocalAckCommit: false,
        requiresLeaseRecovery: evidence.leaseExpired,
        safeToSchedule: false,
        reason: 'Journal recorded submission intent before interruption; reconcile receipt safely.',
      };
    }
    if (evidence.leaseExpired) {
      return {
        ...base,
        classification: 'ownership_abandoned',
        requiresReceiptReconciliation: false,
        requiresLocalAckCommit: false,
        requiresLeaseRecovery: true,
        safeToSchedule: true,
        reason:
          'Claim lease expired with no recorded submission intent; recover ownership before scheduling.',
      };
    }
    return {
      ...base,
      classification: 'recovery_required',
      requiresReceiptReconciliation: false,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: false,
      safeToSchedule: false,
      reason: 'Operation remains claimed under an active lease; wait or verify owner liveness.',
    };
  }

  if (evidence.outboxStatus === 'retry_waiting') {
    return {
      ...base,
      classification: 'retry_scheduled',
      requiresReceiptReconciliation: sawSubmissionEvidence,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: false,
      safeToSchedule: true,
      reason: 'Operation awaits its durable retry eligibility window.',
    };
  }

  if (
    evidence.outboxStatus === 'dead_letter' ||
    evidence.outboxStatus === 'rejected' ||
    evidence.outboxStatus === 'conflict'
  ) {
    return {
      ...base,
      classification:
        evidence.outboxStatus === 'dead_letter' ? 'recovery_required' : 'authoritatively_rejected',
      requiresReceiptReconciliation: false,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: false,
      safeToSchedule: false,
      reason: `Operation is in terminal/review status "${evidence.outboxStatus}".`,
    };
  }

  // Pending with prior submission journal evidence must still reconcile conservatively.
  if (sawSubmissionEvidence) {
    return {
      ...base,
      classification: 'possibly_submitted',
      requiresReceiptReconciliation: true,
      requiresLocalAckCommit: false,
      requiresLeaseRecovery: false,
      safeToSchedule: false,
      reason:
        'Pending outbox entry carries submission journal evidence; reconcile before dispatch.',
    };
  }

  return {
    ...base,
    classification: 'not_submitted',
    requiresReceiptReconciliation: false,
    requiresLocalAckCommit: false,
    requiresLeaseRecovery: false,
    safeToSchedule: true,
    reason: 'No durable claim, in-flight, or submission evidence exists; eligible for scheduling.',
  };
}
