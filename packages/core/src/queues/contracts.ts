import type { ChangeEnvelopeV1 } from '@synclab/protocol';
import type { MutationContext } from '../mutations/types.js';

export const OUTBOX_STATUSES = [
  'pending',
  'claimed',
  'in_flight',
  'acknowledged',
  'retry_waiting',
  'outcome_unknown',
  'conflict',
  'rejected',
  'dead_letter',
] as const;

export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

export const INBOX_STATUSES = [
  'received',
  'validated',
  'ready',
  'applied',
  'blocked',
  'quarantined',
] as const;

export type InboxStatus = (typeof INBOX_STATUSES)[number];

export type QueueErrorCode =
  | 'INVALID_TRANSITION'
  | 'OPERATION_NOT_FOUND'
  | 'LEASE_NOT_FOUND'
  | 'LEASE_OWNER_MISMATCH'
  | 'FENCING_TOKEN_STALE'
  | 'LEASE_EXPIRED'
  | 'AUTHORITATIVE_EVIDENCE_REQUIRED'
  | 'IMMUTABLE_OPERATION_VIOLATION'
  | 'QUEUE_CAPACITY_EXCEEDED'
  | 'DEPENDENCY_CYCLE'
  | 'INBOX_VALIDATION_FAILED'
  | 'INBOX_ENTRY_NOT_FOUND'
  | 'INBOX_INCOMPATIBLE_DUPLICATE'
  | 'QUEUE_TRANSACTION_FAILED';

export interface QueueError {
  readonly code: QueueErrorCode;
  readonly message: string;
}

export type QueueErrorCategory =
  'validation' | 'authorization' | 'transport' | 'conflict' | 'storage' | 'unknown' | 'operator';

/**
 * Combines immutable operation identity/envelope fields (QUE-003) with
 * mutable delivery metadata persisted in `local_outbox`.
 */
export interface QueueOperationRecord {
  // Immutable fields — never altered by queue delivery transitions
  readonly operationId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly protocolVersion: number;
  readonly canonicalEnvelope: string;
  readonly fingerprint: string;
  readonly localSequence: number;
  readonly predecessorOperationId: string | null;
  readonly resultLocalRevision: number;
  readonly createdAt: string;

  // Mutable delivery metadata
  readonly status: OutboxStatus;
  readonly priority: number;
  readonly claimOwner: string | null;
  readonly leaseId: string | null;
  readonly leaseExpiresAt: string | null;
  readonly fencingToken: number;
  readonly dispatchAttemptCount: number;
  readonly nextEligibleAt: string | null;
  readonly lastErrorCode: string | null;
  readonly lastErrorCategory: QueueErrorCategory | null;
  readonly lastTransitionAt: string;
  readonly updatedAt: string;
}

export interface QueueLeaseRecord {
  readonly leaseId: string;
  readonly ownerId: string;
  readonly fencingToken: number;
  readonly operationIds: readonly string[];
  readonly acquiredAt: string;
  readonly expiresAt: string;
  readonly releasedAt: string | null;
  readonly status: 'active' | 'released' | 'expired' | 'recovered';
}

export interface QueueEventRecord {
  readonly id: string;
  readonly operationId: string;
  readonly fromStatus: OutboxStatus | null;
  readonly toStatus: OutboxStatus;
  readonly actor: string;
  readonly fencingToken: number | null;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface InboxEntryRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly streamId: string;
  readonly changeSequence: string;
  readonly recordId: string;
  readonly collectionId: string;
  readonly fingerprint: string;
  readonly canonicalEnvelope: string;
  readonly status: InboxStatus;
  readonly errorCode: string | null;
  readonly receivedAt: string;
  readonly updatedAt: string;
}

export interface QueueCapacityPolicy {
  readonly maxPendingOperations: number;
  readonly maxPendingBytes: number;
  readonly warnRatio: number;
}

export const DEFAULT_QUEUE_CAPACITY_POLICY: QueueCapacityPolicy = {
  maxPendingOperations: 10_000,
  maxPendingBytes: 16 * 1024 * 1024, // 16 MiB UTF-8
  warnRatio: 0.8,
};

export interface QueueCapacitySnapshot {
  readonly pendingCount: number;
  readonly pendingBytes: number;
  readonly maxPendingOperations: number;
  readonly maxPendingBytes: number;
  readonly countRatio: number;
  readonly bytesRatio: number;
  readonly level: 'ok' | 'warning' | 'critical';
  readonly canAccept: boolean;
  readonly reason: string | null;
}

export interface QueueBatchOptions {
  readonly maxOperations?: number;
  readonly maxBytes?: number;
  readonly nowIso?: string;
}

export interface SkippedOperationInfo {
  readonly operationId: string;
  readonly reason:
    | 'ineligible_status'
    | 'delayed'
    | 'dependency_missing'
    | 'dependency_blocked'
    | 'cycle_blocked'
    | 'batch_limit_count'
    | 'batch_limit_bytes';
}

export interface QueueBatch {
  readonly operations: readonly QueueOperationRecord[];
  readonly totalBytes: number;
  readonly skipped: readonly SkippedOperationInfo[];
  readonly hasCycle: boolean;
  readonly cycleBlockedIds: readonly string[];
}

export interface ClaimBatchRequest {
  readonly ownerId: string;
  readonly ttlMs: number;
  readonly maxOperations?: number;
  readonly maxBytes?: number;
}

export type ClaimBatchResult =
  | {
      readonly status: 'claimed';
      readonly lease: QueueLeaseRecord;
      readonly operations: readonly QueueOperationRecord[];
      readonly totalBytes: number;
      readonly skipped: readonly SkippedOperationInfo[];
    }
  | {
      readonly status: 'empty';
      readonly skipped: readonly SkippedOperationInfo[];
    };

export interface QueueTransitionInput {
  readonly operationId: string;
  readonly toStatus: OutboxStatus;
  readonly actor: string;
  readonly leaseOwnerId?: string;
  readonly fencingToken?: number;
  readonly nextEligibleAt?: string | null;
  readonly errorCode?: string | null;
  readonly errorCategory?: QueueErrorCategory | null;
  readonly reason?: string | null;
  /** Required when transitioning to `acknowledged` (QUE-014). */
  readonly authoritativeEvidence?: {
    readonly receiptId: string;
    readonly serverSequence: string;
  };
}

export type QueueTransitionResult =
  | {
      readonly ok: true;
      readonly operation: QueueOperationRecord;
      readonly event: QueueEventRecord;
    }
  | { readonly ok: false; readonly error: QueueError };

export interface StaleClaimRecoveryResult {
  readonly recoveredToPending: readonly string[];
  readonly markedOutcomeUnknown: readonly string[];
  readonly expiredLeaseIds: readonly string[];
}

export type InboxIngestResult =
  | { readonly status: 'received'; readonly entry: InboxEntryRecord; readonly deduplicated: false }
  | {
      readonly status: 'deduplicated';
      readonly entry: InboxEntryRecord;
      readonly deduplicated: true;
    }
  | {
      readonly status: 'quarantined';
      readonly entry: InboxEntryRecord;
      readonly error: QueueError;
    }
  | { readonly status: 'rejected'; readonly error: QueueError };

export interface QueueConsistencyIssue {
  readonly severity: 'error' | 'warning';
  readonly code: string;
  readonly message: string;
  readonly operationId?: string;
}

export interface QueueConsistencyReport {
  readonly ok: boolean;
  readonly checkedAt: string;
  readonly operationCount: number;
  readonly activeLeaseCount: number;
  readonly inboxCount: number;
  readonly issues: readonly QueueConsistencyIssue[];
}

export interface QueueSnapshot {
  readonly scope: MutationContext;
  readonly capturedAt: string;
  readonly totalOutbox: number;
  readonly countsByStatus: Readonly<Record<OutboxStatus, number>>;
  readonly inboxCountsByStatus: Readonly<Record<InboxStatus, number>>;
  readonly activeLeaseCount: number;
  readonly deadLetterCount: number;
  readonly outcomeUnknownCount: number;
  readonly capacity: QueueCapacitySnapshot;
  readonly contiguousAppliedCursors: Readonly<Record<string, string>>;
}

export type QueueEventNotification =
  | {
      readonly type: 'outbox.transitioned';
      readonly operationId: string;
      readonly fromStatus: OutboxStatus | null;
      readonly toStatus: OutboxStatus;
    }
  | {
      readonly type: 'lease.claimed';
      readonly leaseId: string;
      readonly ownerId: string;
      readonly fencingToken: number;
      readonly count: number;
    }
  | {
      readonly type: 'lease.released' | 'lease.recovered';
      readonly leaseId: string;
    }
  | {
      readonly type: 'inbox.updated';
      readonly entryId: string;
      readonly status: InboxStatus;
    };

export interface QueueTx {
  listOperations(): QueueOperationRecord[];
  getOperation(operationId: string): QueueOperationRecord | null;
  updateOperationDelivery(
    operationId: string,
    patch: {
      readonly status: OutboxStatus;
      readonly priority?: number;
      readonly claimOwner: string | null;
      readonly leaseId: string | null;
      readonly leaseExpiresAt: string | null;
      readonly fencingToken: number;
      readonly dispatchAttemptCount: number;
      readonly nextEligibleAt: string | null;
      readonly lastErrorCode: string | null;
      readonly lastErrorCategory: QueueErrorCategory | null;
      readonly lastTransitionAt: string;
      readonly updatedAt: string;
    },
  ): QueueOperationRecord;
  insertQueueEvent(event: QueueEventRecord): void;
  nextFencingToken(): number;
  insertLease(lease: QueueLeaseRecord): void;
  getLease(leaseId: string): QueueLeaseRecord | null;
  listActiveLeases(): QueueLeaseRecord[];
  updateLease(
    leaseId: string,
    patch: {
      readonly expiresAt?: string;
      readonly releasedAt?: string | null;
      readonly status?: QueueLeaseRecord['status'];
    },
  ): QueueLeaseRecord;
  findInboxByStreamSeq(
    workspaceId: string,
    projectId: string,
    streamId: string,
    changeSequence: string,
  ): InboxEntryRecord | null;
  getInboxEntry(id: string): InboxEntryRecord | null;
  insertInboxEntry(entry: InboxEntryRecord): void;
  updateInboxStatus(
    id: string,
    status: InboxStatus,
    errorCode: string | null,
    updatedAt: string,
  ): InboxEntryRecord;
  listInboxEntries(): InboxEntryRecord[];
}

export interface PersistentQueueStore {
  getScopeContext(): MutationContext;
  runAtomic<T>(fn: (tx: QueueTx) => T): T;
  listOperations(): QueueOperationRecord[];
  getOperation(operationId: string): QueueOperationRecord | null;
  listLeases(): QueueLeaseRecord[];
  listEvents(limit?: number): QueueEventRecord[];
  listInboxEntries(): InboxEntryRecord[];
}

export type ValidatedChangeEnvelope = ChangeEnvelopeV1;
