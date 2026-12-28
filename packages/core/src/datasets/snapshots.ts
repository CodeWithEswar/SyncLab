import { canonicalizeStateValue, sha256HexUtf8 } from '@synclab/algorithms';
import { DATASET_FORMAT_VERSION, type DatasetRecord, type DatasetSnapshotV1 } from './contracts.js';

/**
 * Builds a deterministic, checksummed snapshot with explicit consistency boundary (`DATA-025`).
 */
export async function createDatasetSnapshot(input: {
  readonly snapshotId: string;
  readonly datasetId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly schemaVersion: number;
  readonly consistencyBoundary: 'device_local' | 'authoritative_checkpoint';
  readonly checkpointCursor: string | null;
  readonly generatorSeed: string | null;
  readonly records: readonly DatasetRecord[];
  readonly createdAt: string;
}): Promise<DatasetSnapshotV1> {
  const sorted = [...input.records].sort((a, b) => a.recordId.localeCompare(b.recordId));
  const tombstoneCount = sorted.filter((r) => r.deletedAt !== null).length;
  const checksumSha256 = await sha256HexUtf8(
    canonicalizeStateValue({
      collectionId: input.collectionId,
      schemaVersion: input.schemaVersion,
      consistencyBoundary: input.consistencyBoundary,
      checkpointCursor: input.checkpointCursor,
      records: sorted.map((r) => ({
        recordId: r.recordId,
        schemaVersion: r.schemaVersion,
        localRevision: r.localRevision,
        serverRevision: r.serverRevision,
        deletedAt: r.deletedAt,
        payload: r.payload,
      })),
    }),
  );

  return {
    snapshotId: input.snapshotId,
    formatVersion: DATASET_FORMAT_VERSION,
    datasetId: input.datasetId,
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    collectionId: input.collectionId,
    schemaVersion: input.schemaVersion,
    consistencyBoundary: input.consistencyBoundary,
    checkpointCursor: input.checkpointCursor,
    recordCount: sorted.length,
    tombstoneCount,
    checksumSha256,
    generatorSeed: input.generatorSeed,
    records: sorted,
    createdAt: input.createdAt,
  };
}

/**
 * Clones a dataset snapshot into a new isolated scope with fresh record identities,
 * zero copied credentials, zero reused receipts, and zero reused live checkpoints.
 */
export function cloneDatasetWithRemappedIds(input: {
  readonly source: DatasetSnapshotV1;
  readonly targetDatasetId: string;
  readonly targetCollectionId: string;
  readonly allocateId: (oldId: string) => string;
  readonly targetDeviceId: string;
  readonly clonedAt: string;
}): {
  readonly datasetId: string;
  readonly idMap: Readonly<Record<string, string>>;
  readonly records: readonly DatasetRecord[];
} {
  const idMap: Record<string, string> = {};
  for (const r of input.source.records) {
    idMap[r.recordId] = input.allocateId(r.recordId);
  }

  const records: DatasetRecord[] = input.source.records.map((r) => ({
    recordId: idMap[r.recordId] ?? r.recordId,
    collectionId: input.targetCollectionId,
    schemaVersion: r.schemaVersion,
    origin: r.origin,
    payload: r.payload,
    localRevision: 1,
    serverRevision: 0,
    deletedAt: r.deletedAt,
    updatedAt: input.clonedAt,
    deviceId: input.targetDeviceId,
    syncState: 'pending',
  }));

  return {
    datasetId: input.targetDatasetId,
    idMap,
    records,
  };
}

export interface ResetSafetyReport {
  readonly safeToResetWithoutWarning: boolean;
  readonly requiresExplicitConfirmation: boolean;
  readonly pendingOperationCount: number;
  readonly unresolvedConflictCount: number;
  readonly activeExperimentCount: number;
  readonly affectedRecordCount: number;
  readonly warnings: readonly string[];
}

/**
 * Guards laboratory dataset reset against silently discarding unsynchronized data (`DATA-024`).
 */
export function inspectDatasetResetSafety(input: {
  readonly pendingOperationCount: number;
  readonly unresolvedConflictCount: number;
  readonly activeExperimentCount: number;
  readonly affectedRecordCount: number;
}): ResetSafetyReport {
  const warnings: string[] = [];
  if (input.pendingOperationCount > 0) {
    warnings.push(
      `${input.pendingOperationCount} unsynchronized pending operation(s) would be affected.`,
    );
  }
  if (input.unresolvedConflictCount > 0) {
    warnings.push(
      `${input.unresolvedConflictCount} unresolved conflict(s) require inspection before reset.`,
    );
  }
  if (input.activeExperimentCount > 0) {
    warnings.push(
      `${input.activeExperimentCount} active chaos experiment(s) currently reserve this dataset.`,
    );
  }
  const hasBlockers = warnings.length > 0;
  return {
    safeToResetWithoutWarning: !hasBlockers && input.affectedRecordCount === 0,
    requiresExplicitConfirmation: hasBlockers || input.affectedRecordCount > 0,
    pendingOperationCount: input.pendingOperationCount,
    unresolvedConflictCount: input.unresolvedConflictCount,
    activeExperimentCount: input.activeExperimentCount,
    affectedRecordCount: input.affectedRecordCount,
    warnings,
  };
}
