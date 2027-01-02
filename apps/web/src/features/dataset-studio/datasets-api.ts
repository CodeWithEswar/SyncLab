import {
  PROTOCOL_VERSION,
  generateBatchId,
  generateOperationId,
  generateRequestId,
  type PushResponseV1,
} from '@synclab/protocol';
import { apiRequest } from '../workspaces/workspace-api';

export type StorageStatus = 'live' | 'not_enabled_live';

export interface ProjectCollectionOption {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly schemaVersion: number;
  readonly archivedAt: string | null;
}

export interface DatasetGenerationRunDto {
  readonly runId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly collectionSlug: string | null;
  readonly generatorId: string;
  readonly generatorVersion: number;
  readonly seed: string;
  readonly schemaVersion: number;
  readonly configFingerprint: string;
  readonly requestedCount: number;
  readonly actualCount: number;
  readonly createdAt: string;
}

export interface DatasetImportJobDto {
  readonly jobId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly collectionSlug: string | null;
  readonly atomicityMode: string;
  readonly duplicatePolicy: string;
  readonly lifecycle: string;
  readonly totalItems: number;
  readonly committedCount: number;
  readonly rejectedCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DatasetRunsResponse {
  readonly projectId: string;
  readonly storageStatus: StorageStatus;
  readonly generationRuns: readonly DatasetGenerationRunDto[];
  readonly importJobs: readonly DatasetImportJobDto[];
}

export interface PersistedInventoryMovementDto {
  readonly movementId: string;
  readonly operationId: string;
  readonly commandType: string;
  readonly productId: string;
  readonly warehouseId: string;
  readonly quantityDelta: number;
  readonly transferGroupId: string | null;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface InventoryPositionDto {
  readonly productId: string;
  readonly warehouseId: string;
  readonly onHand: number;
}

export interface InventoryMovementsResponse {
  readonly projectId: string;
  readonly storageStatus: StorageStatus;
  readonly movements: readonly PersistedInventoryMovementDto[];
  readonly positions: readonly InventoryPositionDto[];
}

export interface PersistedLedgerAccountDto {
  readonly accountId: string;
  readonly accountCode: string;
  readonly name: string;
  readonly currency: string;
  readonly kind: string;
  readonly allowNegativeBalance: boolean;
  readonly balanceMinor: string;
}

export interface PersistedLedgerTxDto {
  readonly transactionId: string;
  readonly operationId: string;
  readonly currency: string;
  readonly description: string;
  readonly status: string;
  readonly postedAt: string;
  readonly entries: readonly {
    readonly entryId: string;
    readonly accountId: string;
    readonly accountCode: string;
    readonly direction: string;
    readonly amountMinor: string;
  }[];
}

export interface LedgerTransactionsResponse {
  readonly projectId: string;
  readonly storageStatus: StorageStatus;
  readonly accounts: readonly PersistedLedgerAccountDto[];
  readonly transactions: readonly PersistedLedgerTxDto[];
}

export interface ProjectInvariantsResponse {
  readonly projectId: string;
  readonly storageStatus: StorageStatus;
  readonly evaluations: readonly {
    readonly invariantId: string;
    readonly status: string;
    readonly actual: string;
  }[];
}

/**
 * Loads canonical active Data Foundation collections for the selected project.
 */
export async function fetchProjectCollections(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
): Promise<readonly ProjectCollectionOption[]> {
  const res = await apiRequest<{ collections: ProjectCollectionOption[] }>(
    apiBaseUrl,
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/collections?includeArchived=false&limit=100`,
    token,
  );
  return res.collections ?? [];
}

/**
 * Pushes generated or imported records through the canonical `POST /v1/sync/push`
 * protocol in bounded batches (max 25 operations per request) so every committed
 * record lands in `public.records`, `sync_operations`, `operation_receipts`, and
 * `change_log` — never bypassing synchronization (`DATA-009`, `DATA-018`).
 */
export async function pushRecordsViaSync(
  apiBaseUrl: string,
  token: string,
  params: {
    readonly workspaceId: string;
    readonly projectId: string;
    readonly deviceId: string;
    readonly collectionId: string;
    readonly schemaVersion: number;
    readonly records: readonly Readonly<Record<string, unknown>>[];
  },
): Promise<{
  readonly total: number;
  readonly accepted: number;
  readonly duplicate: number;
  readonly rejected: number;
  readonly firstError: string | null;
}> {
  const BATCH_SIZE = 25;
  let accepted = 0;
  let duplicate = 0;
  let rejected = 0;
  let firstError: string | null = null;

  for (let i = 0; i < params.records.length; i += BATCH_SIZE) {
    const chunk = params.records.slice(i, i + BATCH_SIZE);
    const nowIso = new Date().toISOString();
    const operations = chunk.map((payload) => ({
      protocolVersion: PROTOCOL_VERSION,
      operationId: generateOperationId(),
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      deviceId: params.deviceId,
      collectionId: params.collectionId,
      recordId: generateOperationId(),
      operation: { type: 'create' as const, payload },
      baseRevision: null,
      schemaVersion: params.schemaVersion,
      createdAt: nowIso,
    }));

    const res = await apiRequest<PushResponseV1>(apiBaseUrl, '/v1/sync/push', token, {
      method: 'POST',
      body: JSON.stringify({
        messageType: 'sync.push.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: generateRequestId(),
        batchId: generateBatchId(),
        workspaceId: params.workspaceId,
        projectId: params.projectId,
        deviceId: params.deviceId,
        operations,
      }),
    });

    for (const ack of res.results) {
      if (ack.status === 'applied') accepted += 1;
      else if (ack.status === 'duplicate') duplicate += 1;
      else {
        rejected += 1;
        if (!firstError) {
          firstError = 'reason' in ack && typeof ack.reason === 'string' ? ack.reason : ack.status;
        }
      }
    }
  }

  return {
    total: params.records.length,
    accepted,
    duplicate,
    rejected,
    firstError,
  };
}

export async function fetchDatasetRuns(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
): Promise<DatasetRunsResponse> {
  return apiRequest<DatasetRunsResponse>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/datasets/runs?workspaceId=${encodeURIComponent(workspaceId)}`,
    token,
  );
}

export async function recordGenerationRun(
  apiBaseUrl: string,
  token: string,
  projectId: string,
  body: {
    readonly workspaceId: string;
    readonly collectionId: string;
    readonly generatorId: string;
    readonly generatorVersion: number;
    readonly seed: string;
    readonly schemaVersion: number;
    readonly configFingerprint: string;
    readonly requestedCount: number;
    readonly actualCount: number;
  },
): Promise<void> {
  await apiRequest(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/datasets/generation-runs`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

export async function recordImportJob(
  apiBaseUrl: string,
  token: string,
  projectId: string,
  body: {
    readonly workspaceId: string;
    readonly collectionId: string;
    readonly atomicityMode: 'all_or_nothing' | 'per_record' | 'chunk_transaction' | 'async_job';
    readonly duplicatePolicy: 'reject' | 'skip' | 'create_new' | 'update' | 'manual_review';
    readonly lifecycle: 'validated' | 'committed' | 'partial' | 'failed';
    readonly totalItems: number;
    readonly committedCount: number;
    readonly rejectedCount: number;
  },
): Promise<void> {
  await apiRequest(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/datasets/import-jobs`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

export async function fetchInventoryMovements(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
): Promise<InventoryMovementsResponse> {
  return apiRequest<InventoryMovementsResponse>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/datasets/inventory/movements?workspaceId=${encodeURIComponent(workspaceId)}`,
    token,
  );
}

export async function executeInventoryMovement(
  apiBaseUrl: string,
  token: string,
  projectId: string,
  body: {
    readonly workspaceId: string;
    readonly operationId: string;
    readonly commandType:
      | 'inventory.receive'
      | 'inventory.sell'
      | 'inventory.adjust'
      | 'inventory.transfer';
    readonly productId: string;
    readonly warehouseId: string;
    readonly destinationWarehouseId?: string;
    readonly quantity: number;
    readonly adjustmentSign?: 'increase' | 'decrease';
    readonly reason?: string | null;
  },
): Promise<{ readonly status: 'accepted' | 'duplicate' }> {
  return apiRequest<{ status: 'accepted' | 'duplicate' }>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/datasets/inventory/execute`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

export async function fetchLedgerTransactions(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
): Promise<LedgerTransactionsResponse> {
  return apiRequest<LedgerTransactionsResponse>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/transactions?workspaceId=${encodeURIComponent(workspaceId)}`,
    token,
  );
}

export async function postLedgerTransaction(
  apiBaseUrl: string,
  token: string,
  projectId: string,
  body: {
    readonly workspaceId: string;
    readonly operationId: string;
    readonly currency: string;
    readonly description: string;
    readonly entries: readonly {
      readonly accountCode: string;
      readonly accountName?: string;
      readonly accountKind?: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
      readonly allowNegativeBalance?: boolean;
      readonly direction: 'debit' | 'credit';
      readonly amountMinor: string;
    }[];
  },
): Promise<{ readonly status: 'accepted' | 'duplicate' }> {
  return apiRequest<{ status: 'accepted' | 'duplicate' }>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/transactions`,
    token,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

export async function fetchProjectInvariants(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
): Promise<ProjectInvariantsResponse> {
  return apiRequest<ProjectInvariantsResponse>(
    apiBaseUrl,
    `/v1/projects/${encodeURIComponent(projectId)}/invariants?workspaceId=${encodeURIComponent(workspaceId)}`,
    token,
  );
}
