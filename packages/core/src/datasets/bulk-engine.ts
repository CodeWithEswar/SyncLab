import { DATASET_LIMITS, type BulkAtomicityMode, type BulkJobLifecycleState } from './contracts.js';

export interface BulkJobItemResult {
  readonly itemId: string;
  readonly outcome: 'committed' | 'rejected' | 'pending' | 'unknown';
  readonly reason: string | null;
}

export interface BulkJobSnapshot {
  readonly jobId: string;
  readonly atomicityMode: BulkAtomicityMode;
  readonly lifecycle: BulkJobLifecycleState;
  readonly batchSize: number;
  readonly totalItems: number;
  readonly processedCount: number;
  readonly committedCount: number;
  readonly rejectedCount: number;
  readonly pendingCount: number;
  readonly results: readonly BulkJobItemResult[];
  readonly updatedAt: string;
}

export interface BulkWorkItem<T = unknown> {
  readonly itemId: string;
  readonly payload: T;
}

/**
 * Bounded bulk operation runner with explicit atomicity semantics, partial failure
 * visibility, interruption checkpoints, and idempotent resume (`DATA-018`, `DATA-019`).
 */
export class BulkOperationManager {
  private readonly acceptedIds = new Map<string, Set<string>>();
  private readonly snapshots = new Map<string, BulkJobSnapshot>();

  public async runJob<T>(input: {
    readonly jobId: string;
    readonly atomicityMode: BulkAtomicityMode;
    readonly batchSize?: number;
    readonly items: readonly BulkWorkItem<T>[];
    readonly executeItem: (
      item: BulkWorkItem<T>,
    ) => Promise<{ ok: true } | { ok: false; reason: string }>;
    readonly interruptAfterCount?: number;
  }): Promise<BulkJobSnapshot> {
    const batchSize = Math.max(
      1,
      Math.min(input.batchSize ?? DATASET_LIMITS.maxBulkBatchSize, DATASET_LIMITS.maxBulkBatchSize),
    );
    const seen = this.acceptedIds.get(input.jobId) ?? new Set<string>();
    this.acceptedIds.set(input.jobId, seen);

    const results: BulkJobItemResult[] = [];
    let committedCount = 0;
    let rejectedCount = 0;
    let interrupted = false;

    for (let offset = 0; offset < input.items.length; offset += batchSize) {
      const chunk = input.items.slice(offset, offset + batchSize);

      if (input.atomicityMode === 'all_or_nothing' && input.items.length > batchSize) {
        const snapshot: BulkJobSnapshot = {
          jobId: input.jobId,
          atomicityMode: input.atomicityMode,
          lifecycle: 'failed',
          batchSize,
          totalItems: input.items.length,
          processedCount: 0,
          committedCount: 0,
          rejectedCount: input.items.length,
          pendingCount: 0,
          results: input.items.map((it) => ({
            itemId: it.itemId,
            outcome: 'rejected',
            reason: `all_or_nothing batch size ${input.items.length} exceeds limit ${batchSize}.`,
          })),
          updatedAt: new Date().toISOString(),
        };
        this.snapshots.set(input.jobId, snapshot);
        return snapshot;
      }

      for (const item of chunk) {
        if (seen.has(item.itemId)) {
          // Idempotent resume: already-accepted logical operation is never re-executed.
          committedCount += 1;
          results.push({ itemId: item.itemId, outcome: 'committed', reason: 'already_accepted' });
          continue;
        }
        if (
          input.interruptAfterCount !== undefined &&
          results.length >= input.interruptAfterCount
        ) {
          interrupted = true;
          break;
        }
        const outcome = await input.executeItem(item);
        if (outcome.ok) {
          seen.add(item.itemId);
          committedCount += 1;
          results.push({ itemId: item.itemId, outcome: 'committed', reason: null });
        } else {
          rejectedCount += 1;
          results.push({ itemId: item.itemId, outcome: 'rejected', reason: outcome.reason });
          if (input.atomicityMode === 'all_or_nothing') {
            interrupted = false;
            const failedSnapshot: BulkJobSnapshot = {
              jobId: input.jobId,
              atomicityMode: input.atomicityMode,
              lifecycle: 'failed',
              batchSize,
              totalItems: input.items.length,
              processedCount: results.length,
              committedCount: 0,
              rejectedCount: rejectedCount,
              pendingCount: input.items.length - results.length,
              results,
              updatedAt: new Date().toISOString(),
            };
            this.snapshots.set(input.jobId, failedSnapshot);
            return failedSnapshot;
          }
        }
      }
      if (interrupted) break;
    }

    const pendingCount = input.items.length - results.length;
    const lifecycle: BulkJobLifecycleState = interrupted
      ? 'interrupted'
      : rejectedCount === 0
        ? 'completed'
        : committedCount > 0
          ? 'partially-completed'
          : 'failed';

    const snapshot: BulkJobSnapshot = {
      jobId: input.jobId,
      atomicityMode: input.atomicityMode,
      lifecycle,
      batchSize,
      totalItems: input.items.length,
      processedCount: results.length,
      committedCount,
      rejectedCount,
      pendingCount,
      results,
      updatedAt: new Date().toISOString(),
    };
    this.snapshots.set(input.jobId, snapshot);
    return snapshot;
  }

  public getSnapshot(jobId: string): BulkJobSnapshot | undefined {
    return this.snapshots.get(jobId);
  }
}
