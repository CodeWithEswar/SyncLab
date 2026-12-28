import type { LocalCollection, LocalRecord } from '@synclab/storage-contracts';
import type {
  AtomicMutationTx,
  FaultInjectionPoint,
  LocalMutationStore,
  MutationContext,
  OutboxEntry,
  RecordVersionEntry,
} from './types.js';

/**
 * Browser-safe atomic in-memory `LocalMutationStore` with snapshot rollback
 * strictly for isolated sandbox/UI demos and unit tests.
 * Never claims durable OPFS persistence or cloud synchronization.
 */
export class MemoryMutationStore implements LocalMutationStore {
  private readonly context: MutationContext;
  private collections = new Map<string, LocalCollection>();
  private records = new Map<string, LocalRecord>();
  private versions = new Map<string, RecordVersionEntry[]>();
  private outbox = new Map<string, OutboxEntry>();
  private sequence = 0;

  constructor(context: MutationContext, seedCollections: readonly LocalCollection[] = []) {
    this.context = context;
    for (const c of seedCollections) {
      this.collections.set(c.id, c);
    }
  }

  public getScopeContext(): MutationContext {
    return this.context;
  }

  public runAtomic<T>(
    fn: (tx: AtomicMutationTx) => T,
    options?: { readonly faultInjection?: FaultInjectionPoint },
  ): T {
    const fault = options?.faultInjection;
    const prevRecords = new Map(this.records);
    const prevVersions = new Map([...this.versions.entries()].map(([k, v]) => [k, [...v]]));
    const prevOutbox = new Map(this.outbox);
    const prevSeq = this.sequence;

    const tx: AtomicMutationTx = {
      getCollection: (id) => this.collections.get(id) ?? null,
      getRecord: (id) => this.records.get(id) ?? null,
      getOutboxEntry: (id) => this.outbox.get(id) ?? null,
      nextLocalSequence: () => {
        this.sequence += 1;
        return this.sequence;
      },
      upsertRecord: (record) => {
        if (fault === 'before-record') throw new Error('Injected fault: before-record');
        this.records.set(record.id, record);
        if (fault === 'after-record') throw new Error('Injected fault: after-record');
      },
      insertVersion: (version) => {
        const list = this.versions.get(version.recordId) ?? [];
        list.push(version);
        this.versions.set(version.recordId, list);
        if (fault === 'after-version') throw new Error('Injected fault: after-version');
      },
      insertOutbox: (entry) => {
        if (fault === 'before-outbox') throw new Error('Injected fault: before-outbox');
        this.outbox.set(entry.operationId, entry);
        if (fault === 'after-outbox') throw new Error('Injected fault: after-outbox');
      },
    };

    try {
      const result = fn(tx);
      if (fault === 'before-commit') throw new Error('Injected fault: before-commit');
      if (fault === 'after-commit-lost-response') {
        // Deliberately committed — caller fails to receive response!
        throw new Error('Injected fault: after-commit-lost-response');
      }
      return result;
    } catch (err) {
      if (fault !== 'after-commit-lost-response') {
        this.records = prevRecords;
        this.versions = prevVersions;
        this.outbox = prevOutbox;
        this.sequence = prevSeq;
      }
      throw err;
    }
  }

  public getOutboxEntry(operationId: string): OutboxEntry | null {
    return this.outbox.get(operationId) ?? null;
  }

  public getRecord(recordId: string): LocalRecord | null {
    return this.records.get(recordId) ?? null;
  }

  public listOutbox(): OutboxEntry[] {
    return [...this.outbox.values()].sort((a, b) => a.localSequence - b.localSequence);
  }

  public listRecordHistory(recordId: string): RecordVersionEntry[] {
    return [...(this.versions.get(recordId) ?? [])].sort(
      (a, b) => a.localRevision - b.localRevision,
    );
  }

  public listRecords(
    collectionId: string,
    options?: { readonly includeDeleted?: boolean },
  ): LocalRecord[] {
    const includeDeleted = options?.includeDeleted ?? false;
    return [...this.records.values()]
      .filter((r) => r.collectionId === collectionId && (includeDeleted || r.deletedAt === null))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
