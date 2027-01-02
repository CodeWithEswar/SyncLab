export type SyncStudioMode = 'live' | 'simulation';

export type ReadinessStatus = 'ready' | 'not_configured' | 'unavailable';

export interface ReadinessCheckItem {
  readonly status: ReadinessStatus;
  readonly required: boolean;
  readonly detail: string;
}

export interface ApiReadinessResponse {
  readonly status: 'ready' | 'not_ready';
  readonly service: string;
  readonly version: string;
  readonly timestamp: string;
  readonly checks: {
    readonly runtime?: ReadinessCheckItem;
    readonly auth?: ReadinessCheckItem;
    readonly database?: ReadinessCheckItem;
    readonly collections?: ReadinessCheckItem;
    readonly postgres?: ReadinessCheckItem;
  };
}

export interface LiveReceiptItem {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly operationId: string;
  readonly deviceId: string | null;
  readonly actorId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly operationFingerprint: string;
  readonly outcome: 'applied' | 'conflict' | 'rejected';
  readonly resultingRevision: string | null;
  readonly changeLogSequence: string | null;
  readonly conflictId: string | null;
  readonly errorCode: string | null;
  readonly committedAt: string;
}

export interface LiveChangeLogItem {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly sequence: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly operationId: string | null;
  readonly operationFingerprint: string | null;
  readonly changeType: 'insert' | 'update' | 'delete';
  readonly recordRevision: string;
  readonly schemaVersion: number;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly committedAt: string;
}

export interface LiveCloudOperation {
  readonly operationId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly collectionSlug: string | null;
  readonly recordId: string;
  readonly deviceId: string | null;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly status: 'pending' | 'applied' | 'conflicted' | 'rejected';
  readonly protocolVersion: number;
  readonly baseRevision: number | null;
  readonly resultRevision: number | null;
  readonly payloadHash: string;
  readonly errorCode: string | null;
  readonly receivedAt: string;
  readonly processedAt: string | null;
}

export interface LiveOperationsResponse {
  readonly projectId: string;
  readonly operations: readonly LiveCloudOperation[];
  readonly counts?: {
    readonly total: number;
    readonly pending: number;
    readonly applied: number;
    readonly conflicted: number;
    readonly rejected: number;
  };
  readonly storageStatus: string;
}

export interface LivePullResponse {
  readonly messageType: 'sync.pull.response';
  readonly protocolVersion: number;
  readonly requestId: string;
  readonly streamId: string;
  readonly changes: readonly {
    readonly sequence: string;
    readonly collectionId: string;
    readonly recordId: string;
    readonly changeType: string;
    readonly recordRevision: string;
    readonly committedAt: string;
  }[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface LiveBootstrapResponse {
  readonly messageType: 'sync.snapshot.response';
  readonly protocolVersion: number;
  readonly requestId: string;
  readonly manifest: {
    readonly snapshotId: string;
    readonly streamId: string;
    readonly highWaterSequence: string;
    readonly createdAt: string;
  };
  readonly records: readonly {
    readonly recordId: string;
    readonly collectionId: string;
    readonly revision: string;
  }[];
  readonly nextAfterRecordId: string | null;
  readonly hasMore: boolean;
}

export interface LiveRetentionDryRunResponse {
  readonly evaluatedAt: string;
  readonly totalReceipts: number;
  readonly autoCleanupEnabled: boolean;
  readonly preserveIdentityTombstones: boolean;
  readonly retentionDays: number;
  readonly dryRunOnly: boolean;
}

export function truncateSyncId(id: string | null | undefined): string {
  if (!id) return '—';
  if (id.length <= 16) return id;
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

const BROWSER_DEVICE_UUID_KEY = 'synclab.sync.browserDeviceId.v1';

/**
 * Returns a stable valid UUID v4 identifying this browser instance for strict
 * Zod-validated `/v1/sync/pull` and `/v1/sync/bootstrap` calls.
 */
export function getOrCreateBrowserDeviceUuid(): string {
  try {
    const existing = localStorage.getItem(BROWSER_DEVICE_UUID_KEY);
    if (
      existing &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(existing)
    ) {
      return existing;
    }
    const created = crypto.randomUUID();
    localStorage.setItem(BROWSER_DEVICE_UUID_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

export async function fetchApiReadiness(
  apiBaseUrl: string,
  signal?: AbortSignal,
): Promise<ApiReadinessResponse> {
  const url = `${apiBaseUrl.replace(/\/+$/, '')}/ready`;
  const init: RequestInit = {
    method: 'GET',
    headers: { Accept: 'application/json' },
    ...(signal ? { signal } : {}),
  };
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`API readiness returned HTTP ${res.status}`);
  }
  return (await res.json()) as ApiReadinessResponse;
}

export function humanizeSyncLifecycle(
  lifecycle: string,
  hasUnknown = false,
): {
  readonly label: string;
  readonly tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
} {
  if (hasUnknown && (lifecycle === 'failed' || lifecycle === 'partially_completed')) {
    return { label: 'Awaiting confirmation', tone: 'warning' };
  }
  switch (lifecycle) {
    case 'idle':
      return { label: 'Ready', tone: 'neutral' };
    case 'preparing':
      return { label: 'Preparing', tone: 'info' };
    case 'claiming':
      return { label: 'Reserving batch', tone: 'info' };
    case 'pushing':
      return { label: 'Sending changes', tone: 'info' };
    case 'reconciling':
      return { label: 'Checking receipts', tone: 'info' };
    case 'completed':
      return { label: 'Completed', tone: 'success' };
    case 'partially_completed':
      return { label: 'Partially completed', tone: 'warning' };
    case 'offline':
      return { label: 'Offline', tone: 'warning' };
    case 'blocked':
      return { label: 'Blocked', tone: 'warning' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral' };
    case 'failed':
      return { label: 'Request failed', tone: 'danger' };
    default:
      return { label: lifecycle, tone: 'neutral' };
  }
}

export function outcomeBadgeTone(
  outcome: string,
): 'success' | 'warning' | 'danger' | 'neutral' | 'outline' | 'info' {
  switch (outcome) {
    case 'applied':
    case 'acknowledged':
    case 'reconciled':
      return 'success';
    case 'conflict':
    case 'conflicted':
    case 'outcome_unknown':
    case 'retry_waiting':
      return 'warning';
    case 'rejected':
    case 'dead_letter':
      return 'danger';
    case 'pending':
      return 'info';
    default:
      return 'outline';
  }
}
