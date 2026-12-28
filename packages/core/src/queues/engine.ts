import { generateOperationId } from '@synclab/protocol';
import { buildDeterministicBatch } from './batch-builder.js';
import { measureQueueCapacity } from './capacity.js';
import { checkQueueConsistency } from './consistency.js';
import {
  DEFAULT_QUEUE_CAPACITY_POLICY,
  INBOX_STATUSES,
  OUTBOX_STATUSES,
  type ClaimBatchRequest,
  type ClaimBatchResult,
  type InboxEntryRecord,
  type InboxIngestResult,
  type InboxStatus,
  type OutboxStatus,
  type PersistentQueueStore,
  type QueueBatch,
  type QueueBatchOptions,
  type QueueCapacityPolicy,
  type QueueConsistencyReport,
  type QueueError,
  type QueueEventNotification,
  type QueueEventRecord,
  type QueueLeaseRecord,
  type QueueSnapshot,
  type QueueTransitionInput,
  type QueueTransitionResult,
  type StaleClaimRecoveryResult,
} from './contracts.js';
import { QueueEventBus } from './events.js';
import {
  computeContiguousAppliedCursors,
  validateAndFingerprintIncomingChange,
  type IncomingInboxItem,
} from './inbox.js';
import {
  OWNED_OUTBOX_STATUSES,
  assertInboxTransition,
  assertOutboxTransition,
} from './state-machine.js';

class InternalQueueRejection extends Error {
  constructor(public readonly queueError: QueueError) {
    super(queueError.message);
  }
}

export interface PersistentQueueEngineOptions {
  readonly capacityPolicy?: QueueCapacityPolicy;
  readonly clock?: () => Date;
}

/**
 * Framework-independent Persistent Outbox & Inbox Engine (QUE-001..QUE-030).
 * Coordinates explicit state transitions, deterministic batching, monotonic
 * fencing-token leases, stale claim recovery, dead-letter reprocessing,
 * inbox deduplication/quarantine, and reactive post-commit snapshots.
 */
export class PersistentQueueEngine {
  public readonly events = new QueueEventBus();
  private readonly capacityPolicy: QueueCapacityPolicy;
  private readonly clock: () => Date;

  constructor(
    private readonly store: PersistentQueueStore,
    options: PersistentQueueEngineOptions = {},
  ) {
    this.capacityPolicy = options.capacityPolicy ?? DEFAULT_QUEUE_CAPACITY_POLICY;
    this.clock = options.clock ?? (() => new Date());
  }

  private nowIso(): string {
    return this.clock().toISOString();
  }

  public previewNextBatch(options: QueueBatchOptions = {}): QueueBatch {
    return buildDeterministicBatch(this.store.listOperations(), {
      ...options,
      nowIso: options.nowIso ?? this.nowIso(),
    });
  }

  public claimNextBatch(request: ClaimBatchRequest): ClaimBatchResult {
    const nowDate = this.clock();
    const nowIso = nowDate.toISOString();
    const expiresAt = new Date(nowDate.getTime() + Math.max(1000, request.ttlMs)).toISOString();

    const notifications: QueueEventNotification[] = [];

    const result = this.store.runAtomic<ClaimBatchResult>((tx) => {
      const ops = tx.listOperations();
      const batch = buildDeterministicBatch(ops, {
        ...(request.maxOperations !== undefined ? { maxOperations: request.maxOperations } : {}),
        ...(request.maxBytes !== undefined ? { maxBytes: request.maxBytes } : {}),
        nowIso,
      });

      if (batch.operations.length === 0) {
        return { status: 'empty', skipped: batch.skipped };
      }

      const fencingToken = tx.nextFencingToken();
      const leaseId = generateOperationId();
      const lease: QueueLeaseRecord = {
        leaseId,
        ownerId: request.ownerId,
        fencingToken,
        operationIds: batch.operations.map((o) => o.operationId),
        acquiredAt: nowIso,
        expiresAt,
        releasedAt: null,
        status: 'active',
      };
      tx.insertLease(lease);

      const claimedOps = batch.operations.map((op) => {
        const updated = tx.updateOperationDelivery(op.operationId, {
          status: 'claimed',
          claimOwner: request.ownerId,
          leaseId,
          leaseExpiresAt: expiresAt,
          fencingToken,
          dispatchAttemptCount: op.dispatchAttemptCount,
          nextEligibleAt: null,
          lastErrorCode: op.lastErrorCode,
          lastErrorCategory: op.lastErrorCategory,
          lastTransitionAt: nowIso,
          updatedAt: nowIso,
        });
        tx.insertQueueEvent({
          id: generateOperationId(),
          operationId: op.operationId,
          fromStatus: op.status,
          toStatus: 'claimed',
          actor: request.ownerId,
          fencingToken,
          reason: `Claimed under lease ${leaseId}`,
          createdAt: nowIso,
        });
        notifications.push({
          type: 'outbox.transitioned',
          operationId: op.operationId,
          fromStatus: op.status,
          toStatus: 'claimed',
        });
        return updated;
      });

      notifications.push({
        type: 'lease.claimed',
        leaseId,
        ownerId: request.ownerId,
        fencingToken,
        count: claimedOps.length,
      });

      return {
        status: 'claimed',
        lease,
        operations: claimedOps,
        totalBytes: batch.totalBytes,
        skipped: batch.skipped,
      };
    });

    for (const note of notifications) {
      this.events.emit(note);
    }
    return result;
  }

  public renewLease(
    leaseId: string,
    ownerId: string,
    fencingToken: number,
    ttlMs: number,
  ):
    | { readonly ok: true; readonly lease: QueueLeaseRecord }
    | { readonly ok: false; readonly error: QueueError } {
    const nowDate = this.clock();
    const nowIso = nowDate.toISOString();
    const newExpiry = new Date(nowDate.getTime() + Math.max(1000, ttlMs)).toISOString();

    try {
      const lease = this.store.runAtomic((tx) => {
        const existing = tx.getLease(leaseId);
        if (!existing) {
          throw new InternalQueueRejection({
            code: 'LEASE_NOT_FOUND',
            message: `Lease "${leaseId}" does not exist.`,
          });
        }
        if (existing.ownerId !== ownerId) {
          throw new InternalQueueRejection({
            code: 'LEASE_OWNER_MISMATCH',
            message: 'Caller does not own this lease.',
          });
        }
        if (existing.fencingToken !== fencingToken) {
          throw new InternalQueueRejection({
            code: 'FENCING_TOKEN_STALE',
            message: 'Presented fencing token is stale.',
          });
        }
        if (existing.status !== 'active' || Date.parse(existing.expiresAt) <= nowDate.getTime()) {
          throw new InternalQueueRejection({
            code: 'LEASE_EXPIRED',
            message: 'Lease is no longer active and cannot be renewed.',
          });
        }

        const updatedLease = tx.updateLease(leaseId, { expiresAt: newExpiry });
        for (const opId of existing.operationIds) {
          const op = tx.getOperation(opId);
          if (op && op.leaseId === leaseId && op.fencingToken === fencingToken) {
            tx.updateOperationDelivery(opId, {
              status: op.status,
              claimOwner: op.claimOwner,
              leaseId: op.leaseId,
              leaseExpiresAt: newExpiry,
              fencingToken: op.fencingToken,
              dispatchAttemptCount: op.dispatchAttemptCount,
              nextEligibleAt: op.nextEligibleAt,
              lastErrorCode: op.lastErrorCode,
              lastErrorCategory: op.lastErrorCategory,
              lastTransitionAt: op.lastTransitionAt,
              updatedAt: nowIso,
            });
          }
        }
        return updatedLease;
      });
      return { ok: true, lease };
    } catch (err) {
      if (err instanceof InternalQueueRejection) {
        return { ok: false, error: err.queueError };
      }
      return {
        ok: false,
        error: { code: 'QUEUE_TRANSACTION_FAILED', message: 'Failed to renew lease.' },
      };
    }
  }

  public releaseLease(
    leaseId: string,
    ownerId: string,
    fencingToken: number,
    reason = 'Explicit lease release',
  ): { readonly ok: true } | { readonly ok: false; readonly error: QueueError } {
    const nowIso = this.nowIso();
    const notifications: QueueEventNotification[] = [];

    try {
      this.store.runAtomic((tx) => {
        const lease = tx.getLease(leaseId);
        if (!lease) {
          throw new InternalQueueRejection({
            code: 'LEASE_NOT_FOUND',
            message: `Lease "${leaseId}" does not exist.`,
          });
        }
        if (lease.ownerId !== ownerId) {
          throw new InternalQueueRejection({
            code: 'LEASE_OWNER_MISMATCH',
            message: 'Caller does not own this lease.',
          });
        }
        if (lease.fencingToken !== fencingToken) {
          throw new InternalQueueRejection({
            code: 'FENCING_TOKEN_STALE',
            message: 'Presented fencing token is stale.',
          });
        }

        tx.updateLease(leaseId, { status: 'released', releasedAt: nowIso });
        for (const opId of lease.operationIds) {
          const op = tx.getOperation(opId);
          if (
            op &&
            op.leaseId === leaseId &&
            op.fencingToken === fencingToken &&
            op.status === 'claimed'
          ) {
            tx.updateOperationDelivery(opId, {
              status: 'pending',
              claimOwner: null,
              leaseId: null,
              leaseExpiresAt: null,
              fencingToken: op.fencingToken,
              dispatchAttemptCount: op.dispatchAttemptCount,
              nextEligibleAt: null,
              lastErrorCode: op.lastErrorCode,
              lastErrorCategory: op.lastErrorCategory,
              lastTransitionAt: nowIso,
              updatedAt: nowIso,
            });
            tx.insertQueueEvent({
              id: generateOperationId(),
              operationId: opId,
              fromStatus: op.status,
              toStatus: 'pending',
              actor: ownerId,
              fencingToken,
              reason,
              createdAt: nowIso,
            });
            notifications.push({
              type: 'outbox.transitioned',
              operationId: opId,
              fromStatus: op.status,
              toStatus: 'pending',
            });
          }
        }
        notifications.push({ type: 'lease.released', leaseId });
      });

      for (const note of notifications) {
        this.events.emit(note);
      }
      return { ok: true };
    } catch (err) {
      if (err instanceof InternalQueueRejection) {
        return { ok: false, error: err.queueError };
      }
      return {
        ok: false,
        error: { code: 'QUEUE_TRANSACTION_FAILED', message: 'Failed to release lease.' },
      };
    }
  }

  public transitionOperation(input: QueueTransitionInput): QueueTransitionResult {
    const nowIso = this.nowIso();

    try {
      const outcome = this.store.runAtomic((tx) => {
        const op = tx.getOperation(input.operationId);
        if (!op) {
          throw new InternalQueueRejection({
            code: 'OPERATION_NOT_FOUND',
            message: `Operation "${input.operationId}" not found.`,
          });
        }

        const transitionErr = assertOutboxTransition(op.status, input.toStatus);
        if (transitionErr) throw new InternalQueueRejection(transitionErr);

        // Enforce exclusive ownership + fencing token on owned states (QUE-010, QUE-011).
        if (OWNED_OUTBOX_STATUSES.has(op.status)) {
          if (!input.leaseOwnerId || op.claimOwner !== input.leaseOwnerId) {
            throw new InternalQueueRejection({
              code: 'LEASE_OWNER_MISMATCH',
              message: 'Only the active lease owner may transition this operation.',
            });
          }
          if (input.fencingToken === undefined || op.fencingToken !== input.fencingToken) {
            throw new InternalQueueRejection({
              code: 'FENCING_TOKEN_STALE',
              message: `Stale fencing token: expected ${op.fencingToken}, received ${String(input.fencingToken)}.`,
            });
          }
        }

        // Never mark acknowledged without verified authoritative evidence (QUE-014).
        if (input.toStatus === 'acknowledged' && !input.authoritativeEvidence?.receiptId) {
          throw new InternalQueueRejection({
            code: 'AUTHORITATIVE_EVIDENCE_REQUIRED',
            message: 'Transition to "acknowledged" requires authoritative receipt evidence.',
          });
        }

        const staysOwned = OWNED_OUTBOX_STATUSES.has(input.toStatus);
        const attemptIncrement = input.toStatus === 'in_flight' && op.status === 'claimed' ? 1 : 0;

        const updated = tx.updateOperationDelivery(op.operationId, {
          status: input.toStatus,
          claimOwner: staysOwned ? op.claimOwner : null,
          leaseId: staysOwned ? op.leaseId : null,
          leaseExpiresAt: staysOwned ? op.leaseExpiresAt : null,
          fencingToken: op.fencingToken,
          dispatchAttemptCount: op.dispatchAttemptCount + attemptIncrement,
          nextEligibleAt:
            input.toStatus === 'retry_waiting' ? (input.nextEligibleAt ?? null) : null,
          lastErrorCode:
            input.errorCode !== undefined
              ? input.errorCode
              : input.toStatus === 'pending' || input.toStatus === 'acknowledged'
                ? null
                : op.lastErrorCode,
          lastErrorCategory:
            input.errorCategory !== undefined
              ? input.errorCategory
              : input.toStatus === 'pending' || input.toStatus === 'acknowledged'
                ? null
                : op.lastErrorCategory,
          lastTransitionAt: nowIso,
          updatedAt: nowIso,
        });

        const event: QueueEventRecord = {
          id: generateOperationId(),
          operationId: op.operationId,
          fromStatus: op.status,
          toStatus: input.toStatus,
          actor: input.actor,
          fencingToken: op.fencingToken > 0 ? op.fencingToken : null,
          reason:
            input.reason ??
            (input.authoritativeEvidence
              ? `receipt:${input.authoritativeEvidence.receiptId}@${input.authoritativeEvidence.serverSequence}`
              : null),
          createdAt: nowIso,
        };
        tx.insertQueueEvent(event);

        return { operation: updated, event, fromStatus: op.status };
      });

      this.events.emit({
        type: 'outbox.transitioned',
        operationId: outcome.operation.operationId,
        fromStatus: outcome.fromStatus,
        toStatus: outcome.operation.status,
      });

      return { ok: true, operation: outcome.operation, event: outcome.event };
    } catch (err) {
      if (err instanceof InternalQueueRejection) {
        return { ok: false, error: err.queueError };
      }
      return {
        ok: false,
        error: {
          code: 'QUEUE_TRANSACTION_FAILED',
          message: 'Queue state transition failed and was rolled back.',
        },
      };
    }
  }

  /**
   * Recovers expired leases safely (QUE-012, QUE-013, QUE-030):
   * - `claimed` (never dispatched) -> `pending`
   * - `in_flight` (possibly dispatched) -> `outcome_unknown` preserving operationId
   */
  public recoverStaleClaims(): StaleClaimRecoveryResult {
    const nowMs = this.clock().getTime();
    const nowIso = new Date(nowMs).toISOString();
    const notifications: QueueEventNotification[] = [];

    const result = this.store.runAtomic<StaleClaimRecoveryResult>((tx) => {
      const activeLeases = tx.listActiveLeases();
      const recoveredToPending: string[] = [];
      const markedOutcomeUnknown: string[] = [];
      const expiredLeaseIds: string[] = [];

      for (const lease of activeLeases) {
        if (Date.parse(lease.expiresAt) > nowMs) continue;

        expiredLeaseIds.push(lease.leaseId);
        tx.updateLease(lease.leaseId, { status: 'recovered', releasedAt: nowIso });
        notifications.push({ type: 'lease.recovered', leaseId: lease.leaseId });

        for (const opId of lease.operationIds) {
          const op = tx.getOperation(opId);
          if (!op || op.leaseId !== lease.leaseId || op.fencingToken !== lease.fencingToken) {
            continue;
          }

          if (op.status === 'claimed') {
            tx.updateOperationDelivery(opId, {
              status: 'pending',
              claimOwner: null,
              leaseId: null,
              leaseExpiresAt: null,
              fencingToken: op.fencingToken,
              dispatchAttemptCount: op.dispatchAttemptCount,
              nextEligibleAt: null,
              lastErrorCode: op.lastErrorCode,
              lastErrorCategory: op.lastErrorCategory,
              lastTransitionAt: nowIso,
              updatedAt: nowIso,
            });
            tx.insertQueueEvent({
              id: generateOperationId(),
              operationId: opId,
              fromStatus: 'claimed',
              toStatus: 'pending',
              actor: 'stale-claim-recovery',
              fencingToken: lease.fencingToken,
              reason: `Lease ${lease.leaseId} expired before dispatch`,
              createdAt: nowIso,
            });
            recoveredToPending.push(opId);
            notifications.push({
              type: 'outbox.transitioned',
              operationId: opId,
              fromStatus: 'claimed',
              toStatus: 'pending',
            });
          } else if (op.status === 'in_flight') {
            tx.updateOperationDelivery(opId, {
              status: 'outcome_unknown',
              claimOwner: null,
              leaseId: null,
              leaseExpiresAt: null,
              fencingToken: op.fencingToken,
              dispatchAttemptCount: op.dispatchAttemptCount,
              nextEligibleAt: null,
              lastErrorCode: 'LEASE_EXPIRED_IN_FLIGHT',
              lastErrorCategory: 'unknown',
              lastTransitionAt: nowIso,
              updatedAt: nowIso,
            });
            tx.insertQueueEvent({
              id: generateOperationId(),
              operationId: opId,
              fromStatus: 'in_flight',
              toStatus: 'outcome_unknown',
              actor: 'stale-claim-recovery',
              fencingToken: lease.fencingToken,
              reason: `Lease ${lease.leaseId} expired while in_flight — outcome unknown`,
              createdAt: nowIso,
            });
            markedOutcomeUnknown.push(opId);
            notifications.push({
              type: 'outbox.transitioned',
              operationId: opId,
              fromStatus: 'in_flight',
              toStatus: 'outcome_unknown',
            });
          }
        }
      }

      return { recoveredToPending, markedOutcomeUnknown, expiredLeaseIds };
    });

    for (const note of notifications) {
      this.events.emit(note);
    }
    return result;
  }

  /**
   * Explicitly reprocesses a dead-letter operation while preserving its immutable
   * `operationId` and SHA-256 fingerprint (QUE-016, QUE-017).
   */
  public reprocessDeadLetter(
    operationId: string,
    actor: string,
    reason = 'Operator requested dead-letter reprocessing',
  ): QueueTransitionResult {
    return this.transitionOperation({
      operationId,
      toStatus: 'pending',
      actor,
      reason,
      errorCode: null,
      errorCategory: null,
    });
  }

  /**
   * Validates, fingerprints, deduplicates, and quarantines incompatible duplicate
   * incoming authoritative changes (QUE-020, QUE-021, QUE-023).
   */
  public async ingestInboxChange(item: IncomingInboxItem): Promise<InboxIngestResult> {
    const validated = await validateAndFingerprintIncomingChange(item);
    if (!validated.ok) {
      return { status: 'rejected', error: validated.error };
    }

    const { workspaceId, projectId, streamId, envelope, canonicalEnvelope, fingerprint } =
      validated;
    const scope = this.store.getScopeContext();
    if (workspaceId !== scope.workspaceId || projectId !== scope.projectId) {
      return {
        status: 'rejected',
        error: {
          code: 'INBOX_VALIDATION_FAILED',
          message: 'Incoming change envelope does not match the active workspace/project scope.',
        },
      };
    }

    const nowIso = this.nowIso();
    let emitEntry: { id: string; status: InboxStatus } | null = null;

    const result = this.store.runAtomic<InboxIngestResult>((tx) => {
      const existing = tx.findInboxByStreamSeq(workspaceId, projectId, streamId, envelope.sequence);

      if (existing) {
        if (existing.fingerprint === fingerprint) {
          return { status: 'deduplicated', entry: existing, deduplicated: true };
        }
        // Incompatible duplicate for the same authoritative (streamId, sequence) -> quarantine!
        const quarantined = tx.updateInboxStatus(
          existing.id,
          'quarantined',
          'INBOX_INCOMPATIBLE_DUPLICATE',
          nowIso,
        );
        emitEntry = { id: quarantined.id, status: 'quarantined' };
        return {
          status: 'quarantined',
          entry: quarantined,
          error: {
            code: 'INBOX_INCOMPATIBLE_DUPLICATE',
            message: `Conflicting payload received for ${streamId}:${envelope.sequence}. Entry quarantined.`,
          },
        };
      }

      const entry: InboxEntryRecord = {
        id: generateOperationId(),
        workspaceId,
        projectId,
        streamId,
        changeSequence: envelope.sequence,
        recordId: envelope.recordId,
        collectionId: envelope.collectionId,
        fingerprint,
        canonicalEnvelope,
        status: 'received',
        errorCode: null,
        receivedAt: nowIso,
        updatedAt: nowIso,
      };
      tx.insertInboxEntry(entry);
      emitEntry = { id: entry.id, status: 'received' };
      return { status: 'received', entry, deduplicated: false };
    });

    if (emitEntry) {
      this.events.emit({
        type: 'inbox.updated',
        entryId: (emitEntry as { id: string; status: InboxStatus }).id,
        status: (emitEntry as { id: string; status: InboxStatus }).status,
      });
    }
    return result;
  }

  public transitionInboxEntry(
    entryId: string,
    toStatus: InboxStatus,
    errorCode: string | null = null,
  ):
    | { readonly ok: true; readonly entry: InboxEntryRecord }
    | { readonly ok: false; readonly error: QueueError } {
    const nowIso = this.nowIso();
    try {
      const updated = this.store.runAtomic((tx) => {
        const existing = tx.getInboxEntry(entryId);
        if (!existing) {
          throw new InternalQueueRejection({
            code: 'INBOX_ENTRY_NOT_FOUND',
            message: `Inbox entry "${entryId}" not found.`,
          });
        }
        const err = assertInboxTransition(existing.status, toStatus);
        if (err) throw new InternalQueueRejection(err);
        return tx.updateInboxStatus(entryId, toStatus, errorCode, nowIso);
      });
      this.events.emit({ type: 'inbox.updated', entryId: updated.id, status: updated.status });
      return { ok: true, entry: updated };
    } catch (err) {
      if (err instanceof InternalQueueRejection) {
        return { ok: false, error: err.queueError };
      }
      return {
        ok: false,
        error: { code: 'QUEUE_TRANSACTION_FAILED', message: 'Inbox transition failed.' },
      };
    }
  }

  public checkCapacity(incomingEnvelopeBytes = 0) {
    return measureQueueCapacity(
      this.store.listOperations(),
      this.capacityPolicy,
      incomingEnvelopeBytes,
    );
  }

  public checkConsistency(): QueueConsistencyReport {
    return checkQueueConsistency(
      this.store.listOperations(),
      this.store.listLeases(),
      this.store.listInboxEntries(),
      this.nowIso(),
    );
  }

  public getSnapshot(): QueueSnapshot {
    const ops = this.store.listOperations();
    const leases = this.store.listLeases();
    const inbox = this.store.listInboxEntries();

    const countsByStatus = Object.fromEntries(OUTBOX_STATUSES.map((s) => [s, 0])) as Record<
      OutboxStatus,
      number
    >;
    for (const op of ops) {
      countsByStatus[op.status] += 1;
    }

    const inboxCountsByStatus = Object.fromEntries(INBOX_STATUSES.map((s) => [s, 0])) as Record<
      InboxStatus,
      number
    >;
    for (const entry of inbox) {
      inboxCountsByStatus[entry.status] += 1;
    }

    return {
      scope: this.store.getScopeContext(),
      capturedAt: this.nowIso(),
      totalOutbox: ops.length,
      countsByStatus,
      inboxCountsByStatus,
      activeLeaseCount: leases.filter((l) => l.status === 'active').length,
      deadLetterCount: countsByStatus.dead_letter,
      outcomeUnknownCount: countsByStatus.outcome_unknown,
      capacity: measureQueueCapacity(ops, this.capacityPolicy),
      contiguousAppliedCursors: computeContiguousAppliedCursors(inbox),
    };
  }
}
