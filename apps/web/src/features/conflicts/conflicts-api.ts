import { apiRequest } from '../workspaces/workspace-api';

export type ConflictStorageStatus = 'live' | 'not_enabled_live';
export type ProjectConflictStatus = 'open' | 'resolved' | 'dismissed';
export type ProjectResolutionStrategy = 'last_write_wins' | 'manual' | 'server_wins' | 'reject';

export interface ProjectConflictDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly collectionSlug: string | null;
  readonly recordId: string;
  readonly operationId: string | null;
  readonly deviceId: string | null;
  readonly deviceName: string | null;
  readonly conflictType: string;
  readonly baseRevision: number | null;
  readonly serverRevision: number;
  readonly basePayload: Readonly<Record<string, unknown>> | null;
  readonly localPayload: Readonly<Record<string, unknown>> | null;
  readonly remotePayload: Readonly<Record<string, unknown>> | null;
  readonly status: ProjectConflictStatus;
  readonly resolutionStrategy: string | null;
  readonly resolvedBy: string | null;
  readonly createdAt: string;
  readonly resolvedAt: string | null;
}

export interface ProjectConflictCounts {
  readonly total: number;
  readonly open: number;
  readonly resolved: number;
  readonly dismissed: number;
}

export interface ProjectConflictsResponse {
  readonly projectId: string;
  readonly storageStatus: ConflictStorageStatus;
  readonly counts: ProjectConflictCounts;
  readonly conflicts: readonly ProjectConflictDto[];
}

export interface ResolveConflictResponse {
  readonly conflict: ProjectConflictDto;
  readonly appliedRevision: number | null;
  readonly changeLogSequence: string | null;
}

export function formatConflictTypeLabel(rawType: string): string {
  switch (rawType) {
    case 'overlapping_field_changes':
      return 'Overlapping changes';
    case 'concurrent_update':
      return 'Concurrent update';
    case 'delete_update':
      return 'Delete / update';
    case 'update_delete':
      return 'Update / delete';
    case 'concurrent_update_delete':
      return 'Update / delete';
    case 'schema_mismatch':
      return 'Schema mismatch';
    case 'structural_field_conflict':
      return 'Structural overlap';
    case 'non_overlapping_field_changes':
      return 'Disjoint changes';
    case 'domain_constraint_conflict':
      return 'Domain constraint';
    case 'missing_base_version':
      return 'Missing base';
    default:
      return rawType.replace(/_/g, ' ');
  }
}

export function formatConflictStatusLabel(status: ProjectConflictStatus): string {
  if (status === 'open') return 'Unresolved';
  if (status === 'resolved') return 'Resolved';
  return 'Dismissed';
}

export function conflictStatusTone(
  status: ProjectConflictStatus,
): 'warning' | 'success' | 'neutral' {
  if (status === 'open') return 'warning';
  if (status === 'resolved') return 'success';
  return 'neutral';
}

export function truncateConflictId(id: string): string {
  if (id.length <= 14) return id;
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

export interface ConflictFieldDiffRow {
  readonly field: string;
  readonly hasBase: boolean;
  readonly baseValue: unknown;
  readonly localValue: unknown;
  readonly remoteValue: unknown;
  readonly changed: boolean;
  readonly overlapping: boolean;
}

function stableJson(value: unknown): string {
  if (value === undefined) return '__undefined__';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function computeConflictFieldDiffs(conflict: ProjectConflictDto): ConflictFieldDiffRow[] {
  const keys = new Set<string>();
  for (const obj of [conflict.basePayload, conflict.localPayload, conflict.remotePayload]) {
    if (obj) {
      for (const k of Object.keys(obj)) keys.add(k);
    }
  }
  const hasBase = conflict.basePayload !== null;
  const rows: ConflictFieldDiffRow[] = [];
  for (const field of [...keys].sort()) {
    const baseValue = conflict.basePayload?.[field];
    const localValue = conflict.localPayload?.[field];
    const remoteValue = conflict.remotePayload?.[field];
    const localStr = stableJson(localValue);
    const remoteStr = stableJson(remoteValue);
    const baseStr = stableJson(baseValue);
    const localChanged = hasBase ? localStr !== baseStr : localStr !== remoteStr;
    const remoteChanged = hasBase ? remoteStr !== baseStr : localStr !== remoteStr;
    const overlapping = localStr !== remoteStr && localChanged && remoteChanged;
    const changed = localChanged || remoteChanged;
    rows.push({
      field,
      hasBase,
      baseValue,
      localValue,
      remoteValue,
      changed,
      overlapping,
    });
  }
  // Prioritize overlapping conflicts first, then single-side edits, then unchanged.
  return rows.sort((a, b) => {
    if (a.overlapping !== b.overlapping) return a.overlapping ? -1 : 1;
    if (a.changed !== b.changed) return a.changed ? -1 : 1;
    return a.field.localeCompare(b.field);
  });
}

export function formatFieldValue(value: unknown): string {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export async function fetchProjectConflicts(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  status: 'all' | ProjectConflictStatus = 'all',
  signal?: AbortSignal,
): Promise<ProjectConflictsResponse> {
  return apiRequest<ProjectConflictsResponse>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/conflicts?workspaceId=${encodeURIComponent(workspaceId)}&status=${encodeURIComponent(status)}&limit=100`,
    token,
    signal ? { signal } : {},
  );
}

export async function resolveProjectConflict(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  conflictId: string,
  body: {
    readonly status: 'resolved' | 'dismissed';
    readonly strategy: ProjectResolutionStrategy;
    readonly expectedServerRevision?: number;
    readonly resolvedPayload?: Record<string, unknown>;
  },
): Promise<ResolveConflictResponse> {
  return apiRequest<ResolveConflictResponse>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/conflicts/${encodeURIComponent(conflictId)}/resolve`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ workspaceId, ...body }),
    },
  );
}
