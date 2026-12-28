import { generateOperationId } from '@synclab/protocol';
import type { PushSyncEngine } from '../coordinator.js';
import type { SnapshotBootstrapEngine } from './bootstrap-engine.js';
import type { PullSyncEngine } from './pull-engine.js';
import type { BidirectionalMode, BidirectionalSyncSummary, SyncContext } from './types.js';

export interface BidirectionalCoordinatorOptions {
  readonly pushEngine: PushSyncEngine;
  readonly pullEngine: PullSyncEngine;
  readonly bootstrapEngine?: SnapshotBootstrapEngine;
  readonly isOnline?: () => boolean;
}

/**
 * Single Unified Bidirectional Synchronization Coordinator (`INT-003`, `INT-010`, `PULL-022`).
 * Coordinates push, pull, snapshot bootstrap, and recovery under ONE execution generation
 * guard so account/workspace/project/device switches cancel obsolete work immediately.
 */
export class BidirectionalSyncCoordinator {
  private readonly pushEngine: PushSyncEngine;
  private readonly pullEngine: PullSyncEngine;
  private readonly bootstrapEngine: SnapshotBootstrapEngine | undefined;
  private readonly isOnline: () => boolean;

  private activeGeneration = generateOperationId();
  private activeAbort: AbortController | null = null;
  private running = false;

  constructor(options: BidirectionalCoordinatorOptions) {
    this.pushEngine = options.pushEngine;
    this.pullEngine = options.pullEngine;
    this.bootstrapEngine = options.bootstrapEngine;
    this.isOnline = options.isOnline ?? (() => true);
  }

  public getActiveGeneration(): string {
    return this.activeGeneration;
  }

  public isGenerationActive(generation: string): boolean {
    return this.activeGeneration === generation;
  }

  /**
   * Called on sign-out, account switch, workspace switch, or project switch (`INT-010`).
   * Invalidates obsolete async responses and aborts in-flight requests immediately.
   */
  public rotateContextGeneration(): string {
    this.activeAbort?.abort();
    this.pushEngine.cancel();
    this.activeGeneration = generateOperationId();
    return this.activeGeneration;
  }

  public cancel(): void {
    this.activeAbort?.abort();
    this.pushEngine.cancel();
  }

  public isRunning(): boolean {
    return this.running;
  }

  public async run(
    context: Omit<SyncContext, 'executionGeneration'>,
    mode: BidirectionalMode,
    options: { readonly ownerId: string; readonly maxBatches?: number; readonly maxPages?: number },
  ): Promise<BidirectionalSyncSummary> {
    const runId = generateOperationId();
    const startedMs = performance.now();
    const generation = this.activeGeneration;

    if (this.running) {
      return {
        runId,
        mode,
        lifecycle: 'blocked',
        executionGeneration: generation,
        pushAppliedCount: 0,
        pushUnknownCount: 0,
        pullAppliedCount: 0,
        pullConflictsCount: 0,
        endingCursor: null,
        durationMs: 0,
        recoveryReason: null,
        errorMessage: 'A synchronization run is already active.',
      };
    }

    if (!this.isOnline()) {
      return {
        runId,
        mode,
        lifecycle: 'offline',
        executionGeneration: generation,
        pushAppliedCount: 0,
        pushUnknownCount: 0,
        pullAppliedCount: 0,
        pullConflictsCount: 0,
        endingCursor: null,
        durationMs: 0,
        recoveryReason: null,
        errorMessage: 'Offline — pending operations and checkpoints preserved.',
      };
    }

    this.running = true;
    const abort = new AbortController();
    this.activeAbort = abort;
    const fullContext: SyncContext = { ...context, executionGeneration: generation };

    let pushAppliedCount = 0;
    let pushUnknownCount = 0;
    let pullAppliedCount = 0;
    let pullConflictsCount = 0;
    let endingCursor: string | null = null;
    let recoveryReason: string | null = null;
    let errorMessage: string | null = null;
    let lifecycle: BidirectionalSyncSummary['lifecycle'] = 'completed';

    try {
      if (mode === 'bootstrap' || mode === 'recovery') {
        if (!this.bootstrapEngine) {
          return {
            runId,
            mode,
            lifecycle: 'blocked',
            executionGeneration: generation,
            pushAppliedCount,
            pushUnknownCount,
            pullAppliedCount,
            pullConflictsCount,
            endingCursor,
            durationMs: 0,
            recoveryReason: 'BOOTSTRAP_UNAVAILABLE',
            errorMessage: 'Snapshot bootstrap engine is not configured.',
          };
        }
        const boot = await this.bootstrapEngine.executeBootstrap(fullContext, {
          signal: abort.signal,
          ...(options.maxPages !== undefined ? { maxPages: options.maxPages } : {}),
        });
        endingCursor = boot.boundaryCursor;
        pullAppliedCount += boot.recordsActivated;
        pullConflictsCount += boot.conflictsRecorded;
        if (boot.lifecycle !== 'completed' && boot.lifecycle !== 'partially_completed') {
          lifecycle = boot.lifecycle;
          errorMessage = boot.errorMessage;
          return {
            runId,
            mode,
            lifecycle,
            executionGeneration: generation,
            pushAppliedCount,
            pushUnknownCount,
            pullAppliedCount,
            pullConflictsCount,
            endingCursor,
            durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
            recoveryReason,
            errorMessage,
          };
        }
        // Catch up post-snapshot deltas via incremental pull.
        const catchup = await this.pullEngine.executePull(fullContext, {
          signal: abort.signal,
          ...(options.maxPages !== undefined ? { maxPages: options.maxPages } : {}),
        });
        pullAppliedCount += catchup.appliedCount;
        pullConflictsCount += catchup.conflictsRecorded;
        endingCursor = catchup.endingCursor;
        lifecycle = catchup.lifecycle;
        recoveryReason = catchup.recoveryReason;
        errorMessage = catchup.errorMessage;
      } else {
        if (mode === 'push_only' || mode === 'bidirectional') {
          const pushRes = await this.pushEngine.executePush({
            ownerId: options.ownerId,
            signal: abort.signal,
            ...(options.maxBatches !== undefined ? { maxBatches: options.maxBatches } : {}),
          });
          pushAppliedCount = pushRes.appliedCount + pushRes.duplicateCount;
          pushUnknownCount = pushRes.unknownCount;
          if (
            pushRes.lifecycle === 'blocked' ||
            pushRes.lifecycle === 'cancelled' ||
            pushRes.lifecycle === 'offline'
          ) {
            lifecycle = pushRes.lifecycle;
            errorMessage = pushRes.errorMessage;
            return {
              runId,
              mode,
              lifecycle,
              executionGeneration: generation,
              pushAppliedCount,
              pushUnknownCount,
              pullAppliedCount,
              pullConflictsCount,
              endingCursor,
              durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
              recoveryReason,
              errorMessage,
            };
          }
          if (pushRes.lifecycle === 'failed' || pushRes.lifecycle === 'partially_completed') {
            lifecycle = 'partially_completed';
            errorMessage = pushRes.errorMessage;
          }
        }

        if (mode === 'pull_only' || mode === 'bidirectional') {
          const pullRes = await this.pullEngine.executePull(fullContext, {
            signal: abort.signal,
            ...(options.maxPages !== undefined ? { maxPages: options.maxPages } : {}),
          });
          pullAppliedCount = pullRes.appliedCount;
          pullConflictsCount = pullRes.conflictsRecorded;
          endingCursor = pullRes.endingCursor;
          recoveryReason = pullRes.recoveryReason;
          if (pullRes.lifecycle !== 'completed') {
            lifecycle = pullRes.lifecycle;
            errorMessage = pullRes.errorMessage ?? errorMessage;
          }
        }
      }
    } finally {
      this.activeAbort = null;
      this.running = false;
    }

    return {
      runId,
      mode,
      lifecycle,
      executionGeneration: generation,
      pushAppliedCount,
      pushUnknownCount,
      pullAppliedCount,
      pullConflictsCount,
      endingCursor,
      durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
      recoveryReason,
      errorMessage,
    };
  }
}
