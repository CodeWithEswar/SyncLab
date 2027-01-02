import {
  REPLAY_ENGINE_VERSION,
  REPLAY_FORMAT_VERSION,
  type ReplayEventV1,
  type ReplayManifestV1,
} from '@synclab/core';
import type { ProjectOperationSummary } from '../operation-studio/operations-api';
import { apiRequest } from '../workspaces/workspace-api';

export type RecordedSourceKind =
  | 'chaos_report'
  | 'simulation_session'
  | 'consistency_run'
  | 'sync_operations';

export interface RecordedReplaySourceDto {
  readonly sourceId: string;
  readonly sourceKind: RecordedSourceKind;
  readonly name: string;
  readonly status: string;
  readonly eventCount: number;
  readonly replayable: boolean;
  readonly createdAt: string;
}

export interface ReplayExperimentsResponse {
  readonly projectId: string;
  readonly experiments: readonly ReplayManifestV1[];
  readonly recordedSources: readonly RecordedReplaySourceDto[];
  readonly storageStatus: 'live' | 'not_enabled_live';
}

export interface ForkReplayResponse {
  readonly manifest: ReplayManifestV1;
  readonly sharedEventCount: number;
  readonly persistedLive: boolean;
}

export function fetchReplayExperiments(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  signal?: AbortSignal,
): Promise<ReplayExperimentsResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/replay/experiments?workspaceId=${encodeURIComponent(workspaceId)}`;
  return apiRequest<ReplayExperimentsResponse>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
}

export function sourceKindLabel(kind: RecordedSourceKind): string {
  switch (kind) {
    case 'chaos_report':
      return 'Chaos Studio';
    case 'simulation_session':
      return 'Simulation';
    case 'consistency_run':
      return 'Convergence';
    case 'sync_operations':
      return 'Sync Operations';
  }
}

export interface HistoricalRecordMeta {
  readonly kind: 'lab' | 'project_operations';
  readonly operationId?: string;
  readonly collectionName?: string | null;
  readonly recordId?: string;
  readonly operationType?: string;
  readonly serverStatus?: string;
  readonly revision?: number | null;
  readonly recordedAt?: string;
  readonly deviceId?: string | null;
  readonly errorCode?: string | null;
}

export interface NormalizedReplayBundle {
  readonly manifest: ReplayManifestV1;
  readonly events: readonly ReplayEventV1[];
  readonly eventMeta: ReadonlyMap<string, HistoricalRecordMeta>;
  readonly isLab: boolean;
  readonly sourceKind: RecordedSourceKind | 'lab_fixture';
}

/**
 * Converts real project `sync_operations` into an ordered, read-only replay stream.
 * Never fabricates inventory counts — uses `pendingOps` from real statuses and stores
 * actual operation metadata in `eventMeta` so unrecorded fields display "Not recorded".
 */
export function buildReplayFromOperations(
  projectId: string,
  projectName: string,
  operations: readonly ProjectOperationSummary[],
): NormalizedReplayBundle | null {
  if (operations.length === 0) return null;

  const sorted = [...operations].sort(
    (a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt),
  );
  const firstTs = Date.parse(sorted[0]?.receivedAt ?? '') || 0;

  let applied = 0;
  let pending = 0;
  let conflicted = 0;
  const metaMap = new Map<string, HistoricalRecordMeta>();

  const events: ReplayEventV1[] = sorted.map((op, idx) => {
    if (op.status === 'applied') applied += 1;
    else if (op.status === 'pending') pending += 1;
    else if (op.status === 'conflicted') conflicted += 1;

    const ts = Date.parse(op.receivedAt) || firstTs;
    const virtualTimeMs = Math.max(0, ts - firstTs);
    const category: ReplayEventV1['category'] =
      op.status === 'applied'
        ? 'sync_complete'
        : op.status === 'conflicted'
          ? 'response_lost'
          : op.status === 'rejected'
            ? 'response_lost'
            : 'dispatch';

    const eventId = `op-${op.operationId}`;
    metaMap.set(eventId, {
      kind: 'project_operations',
      operationId: op.operationId,
      collectionName: op.collectionName ?? op.collectionSlug ?? null,
      recordId: op.recordId,
      operationType: op.operationType,
      serverStatus: op.status,
      revision: op.resultRevision ?? op.baseRevision,
      recordedAt: op.receivedAt,
      deviceId: op.deviceId,
      errorCode: op.errorCode,
    });

    return {
      eventId,
      experimentId: `ops-${projectId}`,
      sequence: idx + 1,
      schemaVersion: REPLAY_FORMAT_VERSION,
      virtualTimeMs,
      category,
      source: op.status === 'applied' ? 'server' : 'alpha',
      title: `${op.operationType.toUpperCase()} ${op.recordId.slice(0, 12)} (${op.status})`,
      description: `Collection ${op.collectionName ?? op.collectionSlug ?? op.collectionId.slice(0, 8)} · ${op.status}${op.errorCode ? ` · ${op.errorCode}` : ''}.`,
      stateAfter: {
        alpha: applied,
        beta: conflicted,
        server: applied,
        pendingOps: pending,
        lostAckPending: op.status === 'conflicted' || op.status === 'rejected',
        note: `${applied} applied · ${pending} pending · ${conflicted} conflicted`,
      },
    };
  });

  const manifest: ReplayManifestV1 = {
    experimentId: `ops-${projectId}`,
    parentExperimentId: null,
    forkBoundarySequence: null,
    formatVersion: REPLAY_FORMAT_VERSION,
    engineVersion: REPLAY_ENGINE_VERSION,
    name: `${projectName} operation log`,
    mode: 'historical_reconstruction',
    eventCount: events.length,
    createdAt: sorted[0]?.receivedAt ?? new Date().toISOString(),
  };

  return {
    manifest,
    events,
    eventMeta: metaMap,
    isLab: false,
    sourceKind: 'sync_operations',
  };
}
