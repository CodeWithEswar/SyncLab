import { apiRequest } from '../workspaces/workspace-api';

export type CausalityStorageStatus = 'live' | 'not_enabled_live';

export interface CausalityReplicaObservationDto {
  readonly replicaId: string;
  readonly deviceId: string;
  readonly deviceName: string | null;
  readonly deviceType: string | null;
  readonly status: 'active' | 'retired';
  readonly clockSchemaVersion: number;
  readonly createdAt: string;
  readonly retiredAt: string | null;
}

export interface CausalityOperationObservationDto {
  readonly operationId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly recordId: string;
  readonly deviceId: string | null;
  readonly replicaId: string | null;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly baseRevision: number | null;
  readonly resultRevision: number | null;
  readonly protocolVersion: number;
  readonly clockVersion: number | null;
  readonly causalContext: Record<string, unknown> | null;
  readonly status: 'pending' | 'applied' | 'conflicted' | 'rejected';
  readonly receivedAt: string;
  readonly processedAt: string | null;
  readonly errorCode: string | null;
}

export interface CausalityConflictObservationDto {
  readonly conflictId: string;
  readonly recordId: string;
  readonly operationId: string | null;
  readonly conflictType: string;
  readonly causalRelationship: string | null;
  readonly status: 'open' | 'resolved' | 'dismissed';
  readonly createdAt: string;
}

export interface CausalityChangeLogObservationDto {
  readonly sequence: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly changeType: string;
  readonly revision: number | null;
  readonly replicaId: string | null;
  readonly clockVersion: number | null;
  readonly causalContext: Record<string, unknown> | null;
  readonly committedAt: string;
}

export interface ProjectCausalitySnapshotDto {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly causalDomainId: string;
  readonly clockSchemaVersion: 1;
  readonly replicas: readonly CausalityReplicaObservationDto[];
  readonly operations: readonly CausalityOperationObservationDto[];
  readonly conflicts: readonly CausalityConflictObservationDto[];
  readonly changeLog: readonly CausalityChangeLogObservationDto[];
  readonly storageStatus: CausalityStorageStatus;
}

export async function fetchProjectCausality(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  limit = 60,
  signal?: AbortSignal,
): Promise<ProjectCausalitySnapshotDto> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/causality?workspaceId=${encodeURIComponent(workspaceId)}&limit=${limit}`;
  const data = await apiRequest<ProjectCausalitySnapshotDto>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
  if (
    data.workspaceId !== workspaceId ||
    data.projectId !== projectId ||
    data.clockSchemaVersion !== 1 ||
    ![data.replicas, data.operations, data.changeLog, data.conflicts].every(Array.isArray)
  )
    throw new Error('Unexpected causality observation scope or format.');
  return data;
}
