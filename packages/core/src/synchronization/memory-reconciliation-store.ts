import { generateOperationId } from '@synclab/protocol';
import type { MemoryMutationStore } from '../mutations/memory-store.js';
import type { MutationContext } from '../mutations/types.js';
import type { MemoryQueueStore } from '../queues/memory-queue-store.js';
import type {
  LocalReceiptEvidence,
  PushReconciliationStore,
  ReconcileOperationOutcomeInput,
  ReconcileOperationOutcomeResult,
} from './types.js';

/**
 * Browser-safe atomic sandbox reconciliation store wrapping `MemoryQueueStore`
 * and optional `MemoryMutationStore`. Preserves newer local edits and stale-worker
 * receipt evidence strictly for unit tests and Push Studio sandbox mode.
 */
export class MemoryReconciliationStore implements PushReconciliationStore {
  private readonly receipts = new Map<string, LocalReceiptEvidence>();

  constructor(
    private readonly queueStore: MemoryQueueStore,
    private readonly mutationStore?: MemoryMutationStore,
  ) {}

  public getScopeContext(): MutationContext {
    return this.queueStore.getScopeContext();
  }

  public recordReceiptAndReconcile(
    inputs: readonly ReconcileOperationOutcomeInput[],
  ): readonly ReconcileOperationOutcomeResult[] {
    return this.queueStore.runAtomic((tx) => {
      return inputs.map((input): ReconcileOperationOutcomeResult => {
        const op = tx.getOperation(input.operationId);
        const ack = input.ack;
        const resultRevision =
          ack.status === 'applied'
            ? ack.resultRevision
            : ack.status === 'duplicate'
              ? ack.originalResultRevision
              : ack.status === 'conflict'
                ? ack.serverRevision
                : null;
        const receiptId = 'receiptId' in ack && ack.receiptId ? ack.receiptId : null;
        const changeLogSequence =
          'changeLogSequence' in ack && ack.changeLogSequence ? ack.changeLogSequence : null;

        if (!op) {
          this.receipts.set(input.operationId, {
            operationId: input.operationId,
            fingerprint: input.expectedFingerprint,
            receiptId,
            outcome: ack.status,
            resultRevision,
            changeLogSequence,
            recordedAt: input.recordedAt,
            appliedToQueue: false,
          });
          return {
            applied: false,
            staleWorkerPreservedEvidence: true,
            preservedNewerLocalEdit: false,
            finalStatus: 'unchanged',
          };
        }

        // Fencing check (PUSH-015): stale worker preserves receipt evidence without overwriting queue row.
        if (op.claimOwner !== input.leaseOwnerId || op.fencingToken !== input.fencingToken) {
          this.receipts.set(input.operationId, {
            operationId: input.operationId,
            fingerprint: input.expectedFingerprint,
            receiptId,
            outcome: ack.status,
            resultRevision,
            changeLogSequence,
            recordedAt: input.recordedAt,
            appliedToQueue: false,
          });
          return {
            applied: false,
            staleWorkerPreservedEvidence: true,
            preservedNewerLocalEdit: false,
            finalStatus: 'unchanged',
          };
        }

        let targetStatus: ReconcileOperationOutcomeResult['finalStatus'];
        let errorCode: string | null = null;
        let errorCategory: 'validation' | 'transport' | 'conflict' | 'unknown' | null = null;

        switch (ack.status) {
          case 'applied':
          case 'duplicate':
            targetStatus = 'acknowledged';
            break;
          case 'conflict':
            targetStatus = 'conflict';
            errorCode = 'REVISION_CONFLICT';
            errorCategory = 'conflict';
            break;
          case 'rejected':
            targetStatus = 'rejected';
            errorCode = ack.errorCode;
            errorCategory = 'validation';
            break;
          case 'retryable':
            targetStatus = 'retry_waiting';
            errorCode = ack.errorCode;
            errorCategory = 'transport';
            break;
          case 'dependency_blocked':
            targetStatus = 'pending';
            errorCode = 'DEPENDENCY_BLOCKED';
            errorCategory = 'validation';
            break;
          case 'unknown':
          default:
            targetStatus = 'outcome_unknown';
            errorCode = 'OUTCOME_UNKNOWN';
            errorCategory = 'unknown';
            break;
        }

        tx.updateOperationDelivery(op.operationId, {
          status: targetStatus,
          claimOwner: null,
          leaseId: null,
          leaseExpiresAt: null,
          fencingToken: op.fencingToken,
          dispatchAttemptCount: op.dispatchAttemptCount,
          nextEligibleAt: null,
          lastErrorCode: errorCode,
          lastErrorCategory: errorCategory,
          lastTransitionAt: input.recordedAt,
          updatedAt: input.recordedAt,
        });

        const lease = op.leaseId ? tx.getLease(op.leaseId) : null;
        if (
          lease?.status === 'active' &&
          lease.fencingToken === op.fencingToken &&
          !lease.operationIds.some((id) => tx.getOperation(id)?.leaseId === lease.leaseId)
        ) {
          tx.updateLease(lease.leaseId, { status: 'released', releasedAt: input.recordedAt });
        }
        tx.insertQueueEvent({
          id: generateOperationId(),
          operationId: op.operationId,
          fromStatus: op.status,
          toStatus: targetStatus,
          actor: input.leaseOwnerId,
          fencingToken: op.fencingToken,
          reason: receiptId ? `ack:${ack.status} receipt:${receiptId}` : `ack:${ack.status}`,
          createdAt: input.recordedAt,
        });

        this.receipts.set(input.operationId, {
          operationId: input.operationId,
          fingerprint: input.expectedFingerprint,
          receiptId,
          outcome: ack.status,
          resultRevision,
          changeLogSequence,
          recordedAt: input.recordedAt,
          appliedToQueue: true,
        });

        let preservedNewerLocalEdit = false;
        if (
          this.mutationStore &&
          (ack.status === 'applied' || ack.status === 'duplicate') &&
          resultRevision !== null
        ) {
          const current = this.mutationStore.getRecord(op.recordId);
          if (current && current.localRevision > op.resultLocalRevision) {
            preservedNewerLocalEdit = true;
          }
        }

        return {
          applied: true,
          staleWorkerPreservedEvidence: false,
          preservedNewerLocalEdit,
          finalStatus: targetStatus,
        };
      });
    });
  }

  /** Recover evidence only when it belongs to the restored queue. */
  public restoreReceipts(rows: readonly LocalReceiptEvidence[]): void {
    if (
      this.receipts.size ||
      rows.some(
        (row) => this.queueStore.getOperation(row.operationId)?.fingerprint !== row.fingerprint,
      )
    )
      throw new Error('Receipt does not match the restored operation.');
    for (const row of rows) this.receipts.set(row.operationId, { ...row });
  }

  public listReceipts(): readonly LocalReceiptEvidence[] {
    return [...this.receipts.values()];
  }
}
