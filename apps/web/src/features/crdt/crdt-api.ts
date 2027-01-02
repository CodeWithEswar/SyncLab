import { apiRequest } from '../workspaces/workspace-api';

import { crdtWireTypeSchema } from '@synclab/protocol';
import { z } from 'zod';

const observation = z.object({
  recordId: z.string(),
  crdtType: crdtWireTypeSchema,
  crdtVersion: z.literal(1),
  stateFormatVersion: z.literal(1),
  recordIncarnation: z.string(),
  internalState: z.record(z.string(), z.unknown()),
  projectedValue: z.json(),
  authoritativeRevision: z.string().regex(/^[1-9][0-9]*$/),
  updatedAt: z.string(),
});
const replica = z.object({
  replicaId: z.string(),
  replicaIncarnation: z.string(),
  deviceId: z.string(),
  status: z.enum(['active', 'retired']),
  createdAt: z.string(),
});
const receipt = z.object({
  commandId: z.string(),
  recordId: z.string(),
  replicaId: z.string(),
  eventId: z.string(),
  appliedAt: z.string(),
});
const snapshotSchema = z.object({
  workspaceId: z.string(),
  projectId: z.string(),
  storageStatus: z.enum(['live', 'not_enabled_live']),
  states: z.array(observation),
  replicas: z.array(replica),
  receipts: z.array(receipt),
});
export type ProjectCrdtSnapshotDto = z.infer<typeof snapshotSchema>;
export type CrdtStorageStatus = ProjectCrdtSnapshotDto['storageStatus'];
export type CrdtStateObservationDto = z.infer<typeof observation>;
export type CrdtReplicaMetadataDto = z.infer<typeof replica>;
export type CrdtCommandReceiptDto = z.infer<typeof receipt>;

export async function fetchProjectCrdt(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  limit = 50,
  signal?: AbortSignal,
): Promise<ProjectCrdtSnapshotDto> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/crdt?workspaceId=${encodeURIComponent(workspaceId)}&limit=${limit}`;
  const snapshot = snapshotSchema.parse(
    await apiRequest<unknown>(apiBaseUrl, path, token, {
      method: 'GET',
      ...(signal ? { signal } : {}),
    }),
  );
  if (snapshot.projectId !== projectId || snapshot.workspaceId !== workspaceId) {
    throw new Error('Unexpected CRDT observation scope or format.');
  }
  return snapshot;
}
