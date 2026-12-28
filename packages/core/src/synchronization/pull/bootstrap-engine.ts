import {
  DEFAULT_PROTOCOL_LIMITS,
  PROTOCOL_VERSION,
  generateOperationId,
  generateRequestId,
  parseScopedCursor,
  type SnapshotBootstrapRequestV1,
  type SnapshotManifest,
} from '@synclab/protocol';
import type {
  BootstrapExecutionSummary,
  PullLocalStore,
  PullTransportAdapter,
  SyncContext,
} from './types.js';

/**
 * Consistent Snapshot Bootstrap & Full Resynchronization Engine (`PULL-014`–`PULL-016`).
 * Stages bounded pages into `local_snapshots`, validates completeness and scope,
 * preserves all unsynchronized `local_outbox` rows, and activates atomically with
 * the authoritative snapshot boundary cursor.
 */
export class SnapshotBootstrapEngine {
  constructor(
    private readonly store: PullLocalStore,
    private readonly transport: PullTransportAdapter,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  public async executeBootstrap(
    context: SyncContext,
    options: {
      readonly maxPages?: number;
      readonly pageSize?: number;
      readonly signal?: AbortSignal;
    } = {},
  ): Promise<BootstrapExecutionSummary> {
    const runId = generateOperationId();
    const startedMs = performance.now();

    if (!this.transport.bootstrap) {
      return {
        runId,
        lifecycle: 'blocked',
        snapshotId: null,
        boundaryCursor: null,
        pagesStaged: 0,
        recordsActivated: 0,
        preservedPendingCount: 0,
        conflictsRecorded: 0,
        durationMs: 0,
        errorMessage: 'Transport adapter does not support snapshot bootstrap.',
      };
    }

    const maxPages = Math.max(1, Math.min(50, options.maxPages ?? 20));
    const pageSize = Math.max(
      1,
      Math.min(DEFAULT_PROTOCOL_LIMITS.maxPullPageSize, options.pageSize ?? 200),
    );

    let snapshotId: string | undefined;
    let afterRecordId: SnapshotBootstrapRequestV1['afterRecordId'];
    let lastManifest: SnapshotManifest | null = null;
    let pagesStaged = 0;

    for (let page = 0; page < maxPages; page += 1) {
      if (options.signal?.aborted) {
        return {
          runId,
          lifecycle: 'cancelled',
          snapshotId: snapshotId ?? null,
          boundaryCursor: lastManifest?.boundaryCursor ?? null,
          pagesStaged,
          recordsActivated: 0,
          preservedPendingCount: 0,
          conflictsRecorded: 0,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: 'Snapshot bootstrap cancelled before activation.',
        };
      }

      const request: SnapshotBootstrapRequestV1 = {
        messageType: 'sync.snapshot.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: generateRequestId(),
        workspaceId: context.workspaceId as SnapshotBootstrapRequestV1['workspaceId'],
        projectId: context.projectId as SnapshotBootstrapRequestV1['projectId'],
        deviceId: context.deviceId as SnapshotBootstrapRequestV1['deviceId'],
        streamId: context.streamId as SnapshotBootstrapRequestV1['streamId'],
        ...(snapshotId ? { snapshotId } : {}),
        ...(afterRecordId ? { afterRecordId } : {}),
        limit: pageSize,
      };

      const res = await this.transport.bootstrap(request, {
        ...(options.signal ? { signal: options.signal } : {}),
        correlationId: request.requestId,
      });

      if (!res.ok || !res.response) {
        return {
          runId,
          lifecycle: 'failed',
          snapshotId: snapshotId ?? null,
          boundaryCursor: lastManifest?.boundaryCursor ?? null,
          pagesStaged,
          recordsActivated: 0,
          preservedPendingCount: 0,
          conflictsRecorded: 0,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: res.error?.message ?? 'Snapshot page fetch failed.',
        };
      }

      const { manifest, records, nextAfterRecordId, hasMore } = res.response;
      if (
        manifest.workspaceId !== context.workspaceId ||
        manifest.projectId !== context.projectId ||
        manifest.streamId !== context.streamId
      ) {
        return {
          runId,
          lifecycle: 'failed',
          snapshotId: manifest.snapshotId,
          boundaryCursor: null,
          pagesStaged,
          recordsActivated: 0,
          preservedPendingCount: 0,
          conflictsRecorded: 0,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: 'Snapshot manifest scope mismatch.',
        };
      }

      const parsedBoundary = parseScopedCursor(manifest.boundaryCursor);
      if (
        !parsedBoundary ||
        parsedBoundary.workspaceId !== context.workspaceId ||
        parsedBoundary.projectId !== context.projectId
      ) {
        return {
          runId,
          lifecycle: 'failed',
          snapshotId: manifest.snapshotId,
          boundaryCursor: null,
          pagesStaged,
          recordsActivated: 0,
          preservedPendingCount: 0,
          conflictsRecorded: 0,
          durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
          errorMessage: 'Snapshot boundary cursor is invalid or cross-tenant.',
        };
      }

      this.store.stageSnapshotPage(manifest, records);
      snapshotId = manifest.snapshotId;
      lastManifest = manifest;
      pagesStaged += 1;

      if (!hasMore || !nextAfterRecordId) {
        break;
      }
      afterRecordId = nextAfterRecordId;
    }

    if (!lastManifest) {
      return {
        runId,
        lifecycle: 'failed',
        snapshotId: null,
        boundaryCursor: null,
        pagesStaged: 0,
        recordsActivated: 0,
        preservedPendingCount: 0,
        conflictsRecorded: 0,
        durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
        errorMessage: 'No snapshot manifest received.',
      };
    }

    // Atomic activation preserves unsynchronized pending outbox operations (PULL-016).
    const activation = this.store.activateSnapshot(
      lastManifest,
      context.executionGeneration,
      this.clock().toISOString(),
    );

    return {
      runId,
      lifecycle: activation.conflictsRecorded > 0 ? 'partially_completed' : 'completed',
      snapshotId: lastManifest.snapshotId,
      boundaryCursor: lastManifest.boundaryCursor,
      pagesStaged,
      recordsActivated: activation.appliedCount,
      preservedPendingCount: activation.preservedPendingCount,
      conflictsRecorded: activation.conflictsRecorded,
      durationMs: Math.round((performance.now() - startedMs) * 100) / 100,
      errorMessage: null,
    };
  }
}
