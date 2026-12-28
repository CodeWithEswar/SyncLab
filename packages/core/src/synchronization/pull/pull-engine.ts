import {
  DEFAULT_PROTOCOL_LIMITS,
  PROTOCOL_VERSION,
  formatScopedCursor,
  generateOperationId,
  generateRequestId,
  parseScopedCursor,
  type PullRequestV1,
} from '@synclab/protocol';
import type {
  PullExecutionSummary,
  PullLocalStore,
  PullTransportAdapter,
  SyncContext,
} from './types.js';

export interface PullEngineOptions {
  readonly store: PullLocalStore;
  readonly transport: PullTransportAdapter;
  readonly clock?: () => Date;
  readonly isGenerationActive?: (generation: string) => boolean;
}

/**
 * Framework-independent Incremental Pull Synchronization Engine (`PULL-001`–`PULL-025`).
 * - Validates scoped cursors strictly against active `(workspaceId, projectId)`.
 * - Commits remote changes, shadow base state, conflict evidence, inbox metadata, and
 *   checkpoint atomically inside ONE local transaction (`PULL-008`).
 * - Never writes outgoing `local_outbox` operations (`PULL-012`).
 * - Aborts safely if `executionGeneration` is invalidated by account/workspace switch (`INT-010`).
 */
export class PullSyncEngine {
  private readonly store: PullLocalStore;
  private readonly transport: PullTransportAdapter;
  private readonly clock: () => Date;
  private readonly isGenerationActive: (generation: string) => boolean;

  constructor(options: PullEngineOptions) {
    this.store = options.store;
    this.transport = options.transport;
    this.clock = options.clock ?? (() => new Date());
    this.isGenerationActive = options.isGenerationActive ?? (() => true);
  }

  public async executePull(
    context: SyncContext,
    options: {
      readonly maxPages?: number;
      readonly pageSize?: number;
      readonly timeoutMs?: number;
      readonly signal?: AbortSignal;
    } = {},
  ): Promise<PullExecutionSummary> {
    const runId = generateOperationId();
    const startedMs = performance.now();
    const maxPages = Math.max(1, Math.min(20, options.maxPages ?? 5));
    const pageSize = Math.max(
      1,
      Math.min(DEFAULT_PROTOCOL_LIMITS.maxPullPageSize, options.pageSize ?? 100),
    );

    const dbScope = this.store.getScopeContext();
    if (
      dbScope.workspaceId !== context.workspaceId ||
      dbScope.projectId !== context.projectId ||
      dbScope.deviceId !== context.deviceId
    ) {
      return {
        runId,
        lifecycle: 'blocked',
        streamId: context.streamId,
        startingCursor: null,
        endingCursor: null,
        pagesFetched: 0,
        appliedCount: 0,
        duplicateCount: 0,
        skippedOlderCount: 0,
        conflictsRecorded: 0,
        recoveryReason: 'SCOPE_MISMATCH',
        durationMs: 0,
        errorMessage: 'Pull context does not match the active local database scope.',
      };
    }

    const initialCp = this.store.getCheckpoint(context.streamId);
    let currentSequence = initialCp?.cursorSequence ?? '0';
    const startingCursor = initialCp
      ? formatScopedCursor(context.workspaceId, context.projectId, currentSequence)
      : null;

    let pagesFetched = 0;
    let appliedCount = 0;
    let duplicateCount = 0;
    let skippedOlderCount = 0;
    let conflictsRecorded = 0;

    for (let page = 0; page < maxPages; page += 1) {
      if (options.signal?.aborted || !this.isGenerationActive(context.executionGeneration)) {
        return {
          runId,
          lifecycle: 'cancelled',
          streamId: context.streamId,
          startingCursor,
          endingCursor: formatScopedCursor(context.workspaceId, context.projectId, currentSequence),
          pagesFetched,
          appliedCount,
          duplicateCount,
          skippedOlderCount,
          conflictsRecorded,
          recoveryReason: null,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: 'Pull cancelled or execution generation invalidated.',
        };
      }

      const requestCursor =
        currentSequence === '0' && page === 0 && !initialCp
          ? null
          : formatScopedCursor(context.workspaceId, context.projectId, currentSequence);

      const request: PullRequestV1 = {
        messageType: 'sync.pull.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: generateRequestId(),
        workspaceId: context.workspaceId as PullRequestV1['workspaceId'],
        projectId: context.projectId as PullRequestV1['projectId'],
        deviceId: context.deviceId as PullRequestV1['deviceId'],
        streamId: context.streamId as PullRequestV1['streamId'],
        cursor: requestCursor,
        limit: pageSize,
      };

      const res = await this.transport.pull(request, {
        ...(options.signal ? { signal: options.signal } : {}),
        ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
        correlationId: request.requestId,
      });

      // Stale generation guard after async network hop (INT-010).
      if (!this.isGenerationActive(context.executionGeneration)) {
        return {
          runId,
          lifecycle: 'cancelled',
          streamId: context.streamId,
          startingCursor,
          endingCursor: formatScopedCursor(context.workspaceId, context.projectId, currentSequence),
          pagesFetched,
          appliedCount,
          duplicateCount,
          skippedOlderCount,
          conflictsRecorded,
          recoveryReason: null,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: 'Account or workspace switched during pull; response discarded safely.',
        };
      }

      if (res.resyncRequired) {
        this.store.markCheckpointRecoveryRequired(
          context.streamId,
          res.resyncRequired.reason,
          this.clock().toISOString(),
        );
        return {
          runId,
          lifecycle: 'recovery_required',
          streamId: context.streamId,
          startingCursor,
          endingCursor: formatScopedCursor(context.workspaceId, context.projectId, currentSequence),
          pagesFetched,
          appliedCount,
          duplicateCount,
          skippedOlderCount,
          conflictsRecorded,
          recoveryReason: res.resyncRequired.reason,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: res.resyncRequired.message,
        };
      }

      if (!res.ok || !res.response) {
        return {
          runId,
          lifecycle: 'failed',
          streamId: context.streamId,
          startingCursor,
          endingCursor: formatScopedCursor(context.workspaceId, context.projectId, currentSequence),
          pagesFetched,
          appliedCount,
          duplicateCount,
          skippedOlderCount,
          conflictsRecorded,
          recoveryReason: null,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: res.error?.message ?? 'Pull request failed.',
        };
      }

      pagesFetched += 1;
      const pullResp = res.response;
      if (pullResp.streamId !== context.streamId) {
        return {
          runId,
          lifecycle: 'failed',
          streamId: context.streamId,
          startingCursor,
          endingCursor: formatScopedCursor(context.workspaceId, context.projectId, currentSequence),
          pagesFetched,
          appliedCount,
          duplicateCount,
          skippedOlderCount,
          conflictsRecorded,
          recoveryReason: 'STREAM_MISMATCH',
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: 'Pull response streamId did not match requested stream.',
        };
      }

      // Validate nextCursor scope and monotonic progression (PULL-004, PULL-005).
      let nextSeqStr = currentSequence;
      if (pullResp.nextCursor !== null) {
        const parsedNext = parseScopedCursor(pullResp.nextCursor);
        if (
          !parsedNext ||
          parsedNext.workspaceId !== context.workspaceId ||
          parsedNext.projectId !== context.projectId
        ) {
          this.store.markCheckpointRecoveryRequired(
            context.streamId,
            'CHECKPOINT_INVALID',
            this.clock().toISOString(),
          );
          return {
            runId,
            lifecycle: 'recovery_required',
            streamId: context.streamId,
            startingCursor,
            endingCursor: formatScopedCursor(
              context.workspaceId,
              context.projectId,
              currentSequence,
            ),
            pagesFetched,
            appliedCount,
            duplicateCount,
            skippedOlderCount,
            conflictsRecorded,
            recoveryReason: 'CHECKPOINT_INVALID',
            durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
            errorMessage: 'Server returned invalid or cross-tenant cursor.',
          };
        }
        if (parsedNext.sequence < BigInt(currentSequence)) {
          this.store.markCheckpointRecoveryRequired(
            context.streamId,
            'STREAM_RESET',
            this.clock().toISOString(),
          );
          return {
            runId,
            lifecycle: 'recovery_required',
            streamId: context.streamId,
            startingCursor,
            endingCursor: formatScopedCursor(
              context.workspaceId,
              context.projectId,
              currentSequence,
            ),
            pagesFetched,
            appliedCount,
            duplicateCount,
            skippedOlderCount,
            conflictsRecorded,
            recoveryReason: 'STREAM_RESET',
            durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
            errorMessage: 'Server cursor regressed behind local checkpoint.',
          };
        }
        nextSeqStr = parsedNext.sequence.toString(10);
      }

      // Atomic apply + shadow + conflict evidence + checkpoint commit (PULL-008).
      const applyRes = this.store.applyRemotePageAndAdvanceCheckpoint({
        streamId: context.streamId,
        expectedPreviousSequence: currentSequence,
        nextCursorSequence: nextSeqStr,
        executionGeneration: context.executionGeneration,
        changes: pullResp.changes,
        appliedAt: this.clock().toISOString(),
      });

      if (!applyRes.committed) {
        return {
          runId,
          lifecycle: 'failed',
          streamId: context.streamId,
          startingCursor,
          endingCursor: formatScopedCursor(context.workspaceId, context.projectId, currentSequence),
          pagesFetched,
          appliedCount,
          duplicateCount,
          skippedOlderCount,
          conflictsRecorded,
          recoveryReason: null,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: applyRes.error ?? 'Failed to commit remote page and checkpoint atomically.',
        };
      }

      currentSequence = applyRes.checkpointAdvancedTo;
      appliedCount += applyRes.appliedCount;
      duplicateCount += applyRes.duplicateCount;
      skippedOlderCount += applyRes.skippedOlderCount;
      conflictsRecorded += applyRes.conflictsRecorded;

      if (!pullResp.hasMore) {
        break;
      }
    }

    return {
      runId,
      lifecycle: conflictsRecorded > 0 ? 'partially_completed' : 'completed',
      streamId: context.streamId,
      startingCursor,
      endingCursor: formatScopedCursor(context.workspaceId, context.projectId, currentSequence),
      pagesFetched,
      appliedCount,
      duplicateCount,
      skippedOlderCount,
      conflictsRecorded,
      recoveryReason: null,
      durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
      errorMessage: null,
    };
  }
}
