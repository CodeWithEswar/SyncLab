import type { ComparisonMode } from '@synclab/algorithms';
import type { ConsistencyFinding, StateManifestV1, VerificationResult } from '@synclab/core';
import type { LiveChangeLogItem } from '../sync-studio/sync-types';
import { apiRequest } from '../workspaces/workspace-api';

export type ConsistencyStorageStatus = 'live' | 'not_enabled_live';

export interface SavedConsistencyRunDto {
  readonly verificationId: string;
  readonly comparisonMode: ComparisonMode;
  readonly comparisonBoundary: string | null;
  readonly lifecycle: string;
  readonly status: string;
  readonly quiescenceStatus: string;
  readonly visitedNodes: number;
  readonly excludedBranches: number;
  readonly comparedRecords: number;
  readonly findingCount: number;
  readonly stale: boolean;
  readonly summary: string;
  readonly startedAt: string;
  readonly completedAt: string | null;
}

export interface ConsistencyRunsResponse {
  readonly projectId: string;
  readonly runs: readonly SavedConsistencyRunDto[];
  readonly storageStatus: ConsistencyStorageStatus;
}

export interface SaveConsistencyRunResponse {
  readonly verificationId: string;
  readonly projectId: string;
  readonly status: string;
  readonly savedAt: string;
  readonly storageStatus: 'live';
}

export function fetchConsistencyRuns(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  signal?: AbortSignal,
): Promise<ConsistencyRunsResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/consistency/runs?workspaceId=${encodeURIComponent(workspaceId)}`;
  return apiRequest<ConsistencyRunsResponse>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
}

export function saveConsistencyRun(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  verification: VerificationResult,
  manifests: readonly StateManifestV1[],
  findings: readonly ConsistencyFinding[],
): Promise<SaveConsistencyRunResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/consistency/runs`;
  return apiRequest<SaveConsistencyRunResponse>(apiBaseUrl, path, token, {
    method: 'POST',
    body: JSON.stringify({
      workspaceId,
      comparisonMode: verification.comparisonMode,
      comparisonBoundary: verification.comparisonBoundary,
      lifecycle: verification.lifecycle,
      status: verification.status,
      quiescenceStatus: verification.quiescence.status,
      visitedNodes: verification.visitedNodes,
      excludedBranches: verification.excludedBranches,
      comparedRecords: verification.comparedRecords,
      stale: verification.stale,
      summary: verification.summary,
      manifests: manifests.map((m) => ({
        replicaId: m.replicaId,
        comparisonMode: m.comparisonMode,
        schemaVersion: m.schemaVersion,
        stateFormatVersion: m.stateFormatVersion,
        hashFormatVersion: m.hashFormatVersion,
        treeFormatVersion: m.treeFormatVersion,
        capturedCheckpoint: m.capturedCheckpoint,
        capturedGeneration: m.capturedGeneration,
        recordCount: m.recordCount,
        tombstoneCount: m.tombstoneCount,
        rootFingerprint: m.rootFingerprint,
      })),
      findings: findings.slice(0, 200).map((f) => ({
        classification: f.classification,
        severity: f.severity,
        collectionId: f.collectionId,
        recordId: f.recordId,
        explanation: f.explanation,
        recommendedAction: f.recommendedAction,
        safeToAutoReconcile: f.safeToAutoReconcile,
      })),
    }),
  });
}

export function fetchAuthoritativeChangeLog(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  limit = 200,
  signal?: AbortSignal,
): Promise<{ entries: readonly LiveChangeLogItem[] }> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/sync/change-log?afterSequence=0&limit=${limit}`;
  return apiRequest<{ entries: readonly LiveChangeLogItem[] }>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
}

export interface ReconstructedRecord {
  readonly collectionId: string;
  readonly recordId: string;
  readonly revision: string;
  readonly schemaVersion: number;
  readonly deletedAt: string | null;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly latestSequence: bigint;
}

/**
 * Deterministically reconstructs current authoritative record states from the
 * ordered server change log without inventing missing payloads.
 */
export function reconstructRecordsFromChangeLog(
  entries: readonly LiveChangeLogItem[],
): { readonly records: readonly ReconstructedRecord[]; readonly highWaterSequence: bigint } {
  const map = new Map<string, ReconstructedRecord>();
  let maxSeq = 0n;

  for (const entry of entries) {
    let seq = 0n;
    try {
      seq = BigInt(entry.sequence);
    } catch {
      seq = 0n;
    }
    if (seq > maxSeq) maxSeq = seq;

    const key = `${entry.collectionId}:${entry.recordId}`;
    const existing = map.get(key);
    if (existing && existing.latestSequence > seq) continue;

    map.set(key, {
      collectionId: entry.collectionId,
      recordId: entry.recordId,
      revision: entry.recordRevision,
      schemaVersion: entry.schemaVersion,
      deletedAt: entry.changeType === 'delete' ? entry.committedAt : null,
      payload: entry.payload ?? {},
      latestSequence: seq,
    });
  }

  const records = Array.from(map.values()).sort((a, b) =>
    `${a.collectionId}:${a.recordId}`.localeCompare(`${b.collectionId}:${b.recordId}`),
  );

  return { records, highWaterSequence: maxSeq };
}
