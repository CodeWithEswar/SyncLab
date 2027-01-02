import {
  deriveOperationStatus,
  type DeadLetterRecoveryPlan,
  type DerivedOperationStatus,
  type OperationStateDimensions,
  type OperationTraceEvent,
} from '@synclab/core';
import type { SemanticTone } from '@synclab/ui';
import { apiRequest } from '../workspaces/workspace-api';

export type ServerOperationStatus = 'pending' | 'applied' | 'conflicted' | 'rejected';

export type OperationSortOrder = 'latest' | 'oldest';

export interface OperationFilterState {
  readonly status: 'all' | ServerOperationStatus;
  readonly type: 'all' | 'create' | 'update' | 'delete';
  readonly deviceId: string;
  readonly collectionId: string;
  readonly sort: OperationSortOrder;
}

export const DEFAULT_OPERATION_FILTERS: OperationFilterState = {
  status: 'all',
  type: 'all',
  deviceId: 'all',
  collectionId: 'all',
  sort: 'latest',
};

export type OperationInspectorTab = 'overview' | 'request' | 'receipt' | 'recovery' | 'traces';

const VALID_OPERATION_TABS = new Set<string>(['overview', 'request', 'receipt', 'recovery', 'traces']);

export function normalizeOperationTab(tab: string | undefined): OperationInspectorTab {
  return tab && VALID_OPERATION_TABS.has(tab) ? (tab as OperationInspectorTab) : 'overview';
}

export interface ProjectOperationCounts {
  readonly total: number;
  readonly pending: number;
  readonly applied: number;
  readonly conflicted: number;
  readonly rejected: number;
}

export interface ProjectOperationSummary {
  readonly operationId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly collectionSlug: string | null;
  readonly recordId: string;
  readonly deviceId: string | null;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly baseRevision: number | null;
  readonly resultRevision: number | null;
  readonly protocolVersion: number;
  readonly status: ServerOperationStatus;
  readonly payloadHash: string;
  readonly receivedAt: string;
  readonly processedAt: string | null;
  readonly errorCode: string | null;
}

export interface ProjectOperationsResponse {
  readonly projectId: string;
  readonly operations: readonly ProjectOperationSummary[];
  readonly counts: ProjectOperationCounts;
  readonly storageStatus: 'live' | 'not_enabled_live';
}

export interface OperationReceiptDetail {
  readonly receiptId: string;
  readonly outcome: string;
  readonly fingerprint: string;
  readonly resultingRevision: number | null;
  readonly changeLogSequence: number | null;
  readonly conflictId: string | null;
  readonly errorCode: string | null;
  readonly committedAt: string | null;
  readonly expiresAt: string | null;
}

export interface ProjectOperationDetailResponse {
  readonly operation: ProjectOperationSummary;
  readonly sanitizedPayload: unknown;
  readonly sanitizedHeaders: Readonly<Record<string, string>>;
  readonly receipt: OperationReceiptDetail | null;
  readonly traceEvents: readonly OperationTraceEvent[];
}

export function buildDimensionsFromServerOp(
  op: ProjectOperationSummary,
  receipt: OperationReceiptDetail | null = null,
): OperationStateDimensions {
  const hasReceipt = receipt !== null;
  if (op.status === 'applied') {
    return {
      localMutation: 'committed',
      delivery: 'acknowledged',
      authoritativeOutcome: receipt?.outcome === 'duplicate' ? 'duplicate' : 'accepted',
      dependency: 'clear',
      receipt: hasReceipt ? 'available' : 'none',
      conflictId: receipt?.conflictId ?? null,
    };
  }
  if (op.status === 'conflicted') {
    return {
      localMutation: 'committed',
      delivery: 'dead_letter',
      authoritativeOutcome: 'conflicted',
      dependency: 'blocked',
      receipt: hasReceipt ? 'available' : 'none',
      conflictId: receipt?.conflictId ?? null,
    };
  }
  if (op.status === 'rejected') {
    return {
      localMutation: 'committed',
      delivery: 'dead_letter',
      authoritativeOutcome: 'rejected',
      dependency: 'blocked',
      receipt: hasReceipt ? 'available' : 'missing',
      conflictId: receipt?.conflictId ?? null,
    };
  }
  return {
    localMutation: 'committed',
    delivery: 'queued',
    authoritativeOutcome: 'not_yet_verified',
    dependency: 'clear',
    receipt: hasReceipt ? 'available' : 'none',
    conflictId: receipt?.conflictId ?? null,
  };
}

export function deriveServerOpStatus(op: ProjectOperationSummary): DerivedOperationStatus {
  return deriveOperationStatus(buildDimensionsFromServerOp(op));
}

export function operationStatusTone(status: DerivedOperationStatus | ServerOperationStatus): SemanticTone {
  switch (status) {
    case 'acknowledged':
    case 'applied':
      return 'success';
    case 'awaiting_ack':
    case 'recovery_required':
    case 'retry_scheduled':
    case 'conflicted':
      return 'warning';
    case 'failed':
    case 'rejected':
    case 'dead_letter':
      return 'danger';
    case 'not_created':
      return 'neutral';
    default:
      return 'info';
  }
}

export function formatOperationStatusLabel(status: DerivedOperationStatus | ServerOperationStatus): string {
  switch (status) {
    case 'not_created':
      return 'Not created';
    case 'pending':
      return 'Pending';
    case 'queued':
      return 'Queued';
    case 'processing':
      return 'Processing';
    case 'awaiting_ack':
      return 'Awaiting ack';
    case 'retry_scheduled':
      return 'Retry scheduled';
    case 'acknowledged':
    case 'applied':
      return 'Acknowledged';
    case 'conflicted':
      return 'Conflicted';
    case 'failed':
    case 'rejected':
      return 'Rejected';
    case 'dead_letter':
      return 'Dead letter';
    case 'recovery_required':
      return 'Recovery required';
  }
}

export function formatShortId(id: string): string {
  if (id.length <= 14) return id;
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

export function formatOperationTypeLabel(type: 'create' | 'update' | 'delete'): string {
  if (type === 'create') return 'Record creation';
  if (type === 'update') return 'Record update';
  return 'Record deletion';
}

export function formatRelativeTime(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function fetchProjectOperations(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  options: {
    readonly status?: ServerOperationStatus;
    readonly search?: string;
    readonly limit?: number;
    readonly signal?: AbortSignal;
  } = {},
): Promise<ProjectOperationsResponse> {
  const params = new URLSearchParams({ workspaceId });
  if (options.status) params.set('status', options.status);
  if (options.search && options.search.trim().length > 0) params.set('search', options.search.trim());
  if (options.limit) params.set('limit', String(options.limit));
  return apiRequest<ProjectOperationsResponse>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/operations?${params.toString()}`,
    token,
    {
      method: 'GET',
      ...(options.signal ? { signal: options.signal } : {}),
    },
  );
}

export function fetchProjectOperationDetail(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  operationId: string,
  signal?: AbortSignal,
): Promise<ProjectOperationDetailResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/operations/${encodeURIComponent(operationId)}?workspaceId=${encodeURIComponent(workspaceId)}`;
  return apiRequest<ProjectOperationDetailResponse>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
}

export interface ProjectDeviceOption {
  readonly id: string;
  readonly name: string;
  readonly deviceProfile: string;
  readonly replicaId: string;
}

export interface ProjectCollectionOption {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export async function fetchProjectDeviceOptions(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  signal?: AbortSignal,
): Promise<readonly ProjectDeviceOption[]> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/devices?workspaceId=${encodeURIComponent(workspaceId)}`;
  const res = await apiRequest<{
    devices?: readonly {
      id: string;
      name: string;
      device_profile?: string;
      replica_id?: string;
    }[];
  }>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
  return (res.devices ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    deviceProfile: d.device_profile ?? 'unknown',
    replicaId: d.replica_id ?? '',
  }));
}

export async function fetchProjectCollectionOptions(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  signal?: AbortSignal,
): Promise<readonly ProjectCollectionOption[]> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/collections`;
  const res = await apiRequest<{
    collections?: readonly { id: string; name: string; slug: string }[];
  }>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
  return (res.collections ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
  }));
}

export function requestRecoveryPlan(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  operationId: string,
  failureKind: 'unknown_outcome' | 'transient_exhausted' | 'conflict' | 'invalid_payload' | 'domain_constraint',
  hasReceiptLookup: boolean,
  signal?: AbortSignal,
): Promise<DeadLetterRecoveryPlan> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/operations/${encodeURIComponent(operationId)}/recovery-plan`;
  return apiRequest<DeadLetterRecoveryPlan>(apiBaseUrl, path, token, {
    method: 'POST',
    body: JSON.stringify({ workspaceId, failureKind, hasReceiptLookup }),
    ...(signal ? { signal } : {}),
  });
}
