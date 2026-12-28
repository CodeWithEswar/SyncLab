import type { OperationAcknowledgement, PushRequestV1, PushResponseV1 } from '@synclab/protocol';
import type { MutationContext } from '../mutations/types.js';
import type { QueueLeaseRecord, QueueOperationRecord } from '../queues/contracts.js';

export type SyncLifecycleState =
  | 'idle'
  | 'offline'
  | 'preparing'
  | 'claiming'
  | 'pushing'
  | 'reconciling'
  | 'completed'
  | 'partially_completed'
  | 'blocked'
  | 'failed'
  | 'cancelled';

export type SyncErrorCategory =
  | 'authentication_required'
  | 'authorization_denied'
  | 'validation_failed'
  | 'protocol_unsupported'
  | 'dependency_blocked'
  | 'revision_conflict'
  | 'operation_identity_mismatch'
  | 'rate_limited'
  | 'server_unavailable'
  | 'transport_failed'
  | 'response_invalid'
  | 'outcome_unknown'
  | 'local_reconciliation_failed';

export type PushTransportErrorKind =
  'timeout' | 'aborted' | 'network' | 'http_error' | 'response_too_large' | 'response_invalid';

export interface PushTransportResult {
  readonly ok: boolean;
  readonly httpStatus: number | null;
  readonly requestId: string;
  readonly batchId: string;
  readonly encodedRequestBytes: number;
  readonly durationMs: number;
  readonly response?: PushResponseV1;
  readonly error?: {
    readonly kind: PushTransportErrorKind;
    readonly category: SyncErrorCategory;
    readonly code: string;
    readonly message: string;
  };
}

export interface PushTransportAdapter {
  push(
    request: PushRequestV1,
    options?: {
      readonly signal?: AbortSignal;
      readonly timeoutMs?: number;
      readonly correlationId?: string;
    },
  ): Promise<PushTransportResult>;
}

export interface LocalReceiptEvidence {
  readonly operationId: string;
  readonly fingerprint: string;
  readonly receiptId: string | null;
  readonly outcome: OperationAcknowledgement['status'];
  readonly resultRevision: string | null;
  readonly changeLogSequence: string | null;
  readonly recordedAt: string;
  readonly appliedToQueue: boolean;
}

export interface ReconcileOperationOutcomeInput {
  readonly operationId: string;
  readonly expectedFingerprint: string;
  readonly leaseOwnerId: string;
  readonly fencingToken: number;
  readonly ack: OperationAcknowledgement;
  readonly recordedAt: string;
}

export interface ReconcileOperationOutcomeResult {
  readonly applied: boolean;
  readonly staleWorkerPreservedEvidence: boolean;
  readonly preservedNewerLocalEdit: boolean;
  readonly finalStatus:
    | 'acknowledged'
    | 'conflict'
    | 'rejected'
    | 'retry_waiting'
    | 'pending'
    | 'outcome_unknown'
    | 'unchanged';
}

export interface PushReconciliationStore {
  getScopeContext(): MutationContext;
  recordReceiptAndReconcile(
    inputs: readonly ReconcileOperationOutcomeInput[],
  ): readonly ReconcileOperationOutcomeResult[];
  listReceipts(): readonly LocalReceiptEvidence[];
}

export interface PushTimelineEntry {
  readonly id: string;
  readonly stage: SyncLifecycleState;
  readonly message: string;
  readonly timestamp: string;
  readonly durationMs?: number;
}

export interface PushRequestHistoryEntry {
  readonly requestId: string;
  readonly batchId: string;
  readonly method: 'POST';
  readonly path: string;
  readonly operationCount: number;
  readonly encodedRequestBytes: number;
  readonly httpStatus: number | null;
  readonly durationMs: number;
  readonly timestamp: string;
  readonly outcome: 'ok' | 'partial' | 'error' | 'unknown';
  readonly errorCategory: SyncErrorCategory | null;
}

export interface PushExecutionSummary {
  readonly runId: string;
  readonly lifecycle: SyncLifecycleState;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly totalDurationMs: number;
  readonly batchesAttempted: number;
  readonly operationsAttempted: number;
  readonly appliedCount: number;
  readonly duplicateCount: number;
  readonly conflictCount: number;
  readonly rejectedCount: number;
  readonly retryableCount: number;
  readonly dependencyBlockedCount: number;
  readonly unknownCount: number;
  readonly staleEvidencePreservedCount: number;
  readonly newerLocalEditsPreservedCount: number;
  readonly errorCategory: SyncErrorCategory | null;
  readonly errorMessage: string | null;
  readonly timeline: readonly PushTimelineEntry[];
}

export interface PushExecutionOptions {
  readonly ownerId: string;
  readonly leaseTtlMs?: number;
  readonly maxBatches?: number;
  readonly maxOperationsPerBatch?: number;
  readonly maxBytesPerBatch?: number;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export type PushSyncEvent =
  | { readonly type: 'push.started'; readonly runId: string; readonly scope: MutationContext }
  | {
      readonly type: 'push.batch.claimed';
      readonly runId: string;
      readonly lease: QueueLeaseRecord;
      readonly count: number;
    }
  | {
      readonly type: 'push.batch.dispatched';
      readonly runId: string;
      readonly requestId: string;
      readonly batchId: string;
      readonly count: number;
      readonly encodedBytes: number;
    }
  | {
      readonly type: 'push.response.received';
      readonly runId: string;
      readonly requestId: string;
      readonly httpStatus: number | null;
      readonly durationMs: number;
    }
  | {
      readonly type:
        | 'push.operation.acknowledged'
        | 'push.operation.conflicted'
        | 'push.operation.rejected'
        | 'push.outcome.unknown';
      readonly runId: string;
      readonly operationId: string;
      readonly status: OperationAcknowledgement['status'];
    }
  | {
      readonly type: 'push.batch.reconciled';
      readonly runId: string;
      readonly batchId: string;
      readonly appliedCount: number;
      readonly unknownCount: number;
    }
  | {
      readonly type: 'push.completed' | 'push.failed' | 'push.cancelled';
      readonly runId: string;
      readonly summary: PushExecutionSummary;
    };

export interface PushMetricsSnapshot {
  readonly totalRuns: number;
  readonly totalRequests: number;
  readonly totalApplied: number;
  readonly totalDuplicates: number;
  readonly totalConflicts: number;
  readonly totalRejected: number;
  readonly totalUnknown: number;
  readonly lastRunAt: string | null;
  readonly lastRequestDurationMs: number | null;
}

export type ClaimedOpWithEnvelope = QueueOperationRecord;
