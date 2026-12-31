import type { MutationContext, OutboxEntry } from '../mutations/types.js';
import type {
  InboxEntryRecord,
  InboxStatus,
  PersistentQueueStore,
  QueueEventRecord,
  QueueLeaseRecord,
  QueueOperationRecord,
  QueueTx,
} from './contracts.js';

/**
 * Browser-safe atomic in-memory `PersistentQueueStore` with snapshot rollback
 * strictly for isolated sandbox/UI demos and unit tests.
 * Never claims durable SQLite persistence (QUE-001, QUE-002).
 */
export class MemoryQueueStore implements PersistentQueueStore {
  private readonly context: MutationContext;
  private operations = new Map<string, QueueOperationRecord>();
  private leases = new Map<string, QueueLeaseRecord>();
  private events: QueueEventRecord[] = [];
  private inbox = new Map<string, InboxEntryRecord>();
  private fencingCounter = 0;

  constructor(context: MutationContext, seedOutbox: readonly OutboxEntry[] = []) {
    this.context = context;
    for (const entry of seedOutbox) {
      this.seedFromOutboxEntry(entry);
    }
  }

  public seedFromOutboxEntry(entry: OutboxEntry, priority = 10): QueueOperationRecord {
    const rec: QueueOperationRecord = {
      operationId: entry.operationId,
      collectionId: entry.collectionId,
      recordId: entry.recordId,
      operationType: entry.operationType,
      protocolVersion: entry.protocolVersion,
      canonicalEnvelope: entry.canonicalEnvelope,
      fingerprint: entry.fingerprint,
      localSequence: entry.localSequence,
      predecessorOperationId: entry.predecessorOperationId,
      resultLocalRevision: entry.resultLocalRevision,
      createdAt: entry.createdAt,
      status: entry.status,
      priority,
      claimOwner: null,
      leaseId: null,
      leaseExpiresAt: null,
      fencingToken: 0,
      dispatchAttemptCount: 0,
      nextEligibleAt: null,
      lastErrorCode: null,
      lastErrorCategory: null,
      lastTransitionAt: entry.createdAt,
      updatedAt: entry.createdAt,
    };
    this.operations.set(rec.operationId, rec);
    return rec;
  }

  public getScopeContext(): MutationContext {
    return this.context;
  }

  public runAtomic<T>(fn: (tx: QueueTx) => T): T {
    const prevOps = new Map(this.operations);
    const prevLeases = new Map(this.leases);
    const prevEvents = [...this.events];
    const prevInbox = new Map(this.inbox);
    const prevFencing = this.fencingCounter;

    const tx: QueueTx = {
      listOperations: () =>
        [...this.operations.values()].sort((a, b) => a.localSequence - b.localSequence),
      getOperation: (id) => this.operations.get(id) ?? null,
      updateOperationDelivery: (operationId, patch) => {
        const existing = this.operations.get(operationId);
        if (!existing) throw new Error(`Operation not found: ${operationId}`);
        const updated: QueueOperationRecord = {
          ...existing,
          status: patch.status,
          ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
          claimOwner: patch.claimOwner,
          leaseId: patch.leaseId,
          leaseExpiresAt: patch.leaseExpiresAt,
          fencingToken: patch.fencingToken,
          dispatchAttemptCount: patch.dispatchAttemptCount,
          nextEligibleAt: patch.nextEligibleAt,
          lastErrorCode: patch.lastErrorCode,
          lastErrorCategory: patch.lastErrorCategory,
          lastTransitionAt: patch.lastTransitionAt,
          updatedAt: patch.updatedAt,
        };
        this.operations.set(operationId, updated);
        return updated;
      },
      insertQueueEvent: (event) => {
        this.events.push(event);
      },
      nextFencingToken: () => {
        this.fencingCounter += 1;
        return this.fencingCounter;
      },
      insertLease: (lease) => {
        this.leases.set(lease.leaseId, lease);
      },
      getLease: (leaseId) => this.leases.get(leaseId) ?? null,
      listActiveLeases: () => [...this.leases.values()].filter((l) => l.status === 'active'),
      updateLease: (leaseId, patch) => {
        const existing = this.leases.get(leaseId);
        if (!existing) throw new Error(`Lease not found: ${leaseId}`);
        const updated: QueueLeaseRecord = {
          ...existing,
          ...(patch.expiresAt !== undefined ? { expiresAt: patch.expiresAt } : {}),
          ...(patch.releasedAt !== undefined ? { releasedAt: patch.releasedAt } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
        };
        this.leases.set(leaseId, updated);
        return updated;
      },
      findInboxByStreamSeq: (workspaceId, projectId, streamId, changeSequence) => {
        for (const entry of this.inbox.values()) {
          if (
            entry.workspaceId === workspaceId &&
            entry.projectId === projectId &&
            entry.streamId === streamId &&
            entry.changeSequence === changeSequence
          ) {
            return entry;
          }
        }
        return null;
      },
      getInboxEntry: (id) => this.inbox.get(id) ?? null,
      insertInboxEntry: (entry) => {
        this.inbox.set(entry.id, entry);
      },
      updateInboxStatus: (id, status: InboxStatus, errorCode, updatedAt) => {
        const existing = this.inbox.get(id);
        if (!existing) throw new Error(`Inbox entry not found: ${id}`);
        const updated: InboxEntryRecord = { ...existing, status, errorCode, updatedAt };
        this.inbox.set(id, updated);
        return updated;
      },
      listInboxEntries: () => [...this.inbox.values()],
    };

    try {
      return fn(tx);
    } catch (err) {
      this.operations = prevOps;
      this.leases = prevLeases;
      this.events = prevEvents;
      this.inbox = prevInbox;
      this.fencingCounter = prevFencing;
      throw err;
    }
  }

  public listOperations(): QueueOperationRecord[] {
    return [...this.operations.values()].sort((a, b) => a.localSequence - b.localSequence);
  }

  public getOperation(operationId: string): QueueOperationRecord | null {
    return this.operations.get(operationId) ?? null;
  }

  public listLeases(): QueueLeaseRecord[] {
    return [...this.leases.values()].sort((a, b) => b.fencingToken - a.fencingToken);
  }

  public listEvents(limit = 100): QueueEventRecord[] {
    return [...this.events].slice(-Math.max(1, limit)).reverse();
  }

  public listInboxEntries(): InboxEntryRecord[] {
    return [...this.inbox.values()].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  }

  /**
   * Exports a cloned snapshot of all in-memory queue tables for isolated
   * checkpoint serialization (never mutates internal references).
   */
  public exportSnapshot(): {
    readonly operations: readonly QueueOperationRecord[];
    readonly leases: readonly QueueLeaseRecord[];
    readonly events: readonly QueueEventRecord[];
    readonly inbox: readonly InboxEntryRecord[];
    readonly fencingCounter: number;
  } {
    return {
      operations: this.listOperations().map((o) => ({ ...o })),
      leases: [...this.leases.values()].map((l) => ({
        ...l,
        operationIds: [...l.operationIds],
      })),
      events: this.events.map((e) => ({ ...e })),
      inbox: this.listInboxEntries().map((i) => ({ ...i })),
      fencingCounter: this.fencingCounter,
    };
  }

  /**
   * Restores a previously exported snapshot atomically into this isolated
   * sandbox store, preserving operation IDs, fencing counters, and history.
   */
  public restoreSnapshot(snapshot: {
    readonly operations: readonly QueueOperationRecord[];
    readonly leases: readonly QueueLeaseRecord[];
    readonly events: readonly QueueEventRecord[];
    readonly inbox: readonly InboxEntryRecord[];
    readonly fencingCounter: number;
  }): void {
    this.operations = new Map(snapshot.operations.map((o) => [o.operationId, { ...o }]));
    this.leases = new Map(
      snapshot.leases.map((l) => [l.leaseId, { ...l, operationIds: [...l.operationIds] }]),
    );
    this.events = snapshot.events.map((e) => ({ ...e }));
    this.inbox = new Map(snapshot.inbox.map((i) => [i.id, { ...i }]));
    this.fencingCounter = Math.max(0, Math.floor(snapshot.fencingCounter));
  }
}
