import { z } from 'zod';
import {
  STORAGE_LIMITS,
  boundedJsonObjectSchema,
  slugSchema,
  type ConflictStrategy,
  type JsonObject,
} from './shared.js';

export {
  STORAGE_LIMITS,
  boundedJsonObjectSchema,
  measureUtf8Bytes,
  slugSchema,
  type ConflictStrategy,
  type JsonObject,
} from './shared.js';

export type DeviceType = 'virtual' | 'browser' | 'node' | 'mobile' | 'external';
export type DeviceStatus = 'active' | 'paused' | 'decommissioned';
export type OperationType = 'create' | 'update' | 'delete';
export type OperationStatus = 'pending' | 'applied' | 'conflicted' | 'rejected';
export type ChangeType = 'insert' | 'update' | 'delete';
export type ConflictType =
  'concurrent_update' | 'delete_update' | 'update_delete' | 'schema_mismatch';
export type ConflictStatus = 'open' | 'resolved' | 'dismissed';
export type SimulationRunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type DatabaseErrorCode =
  | 'CONNECTION_UNAVAILABLE'
  | 'TRANSACTION_FAILED'
  | 'CONSTRAINT_VIOLATION'
  | 'UNIQUE_CONFLICT'
  | 'FOREIGN_KEY_VIOLATION'
  | 'AUTHORIZATION_DENIED'
  | 'SERIALIZATION_FAILURE'
  | 'DEADLOCK_DETECTED'
  | 'QUERY_TIMEOUT'
  | 'SCHEMA_INCOMPATIBLE'
  | 'RESOURCE_NOT_FOUND'
  | 'UNKNOWN_DATABASE_ERROR';

export class StorageError extends Error {
  public readonly code: DatabaseErrorCode;
  public readonly retryable: boolean;
  public readonly sqlState: string | undefined;

  constructor(
    code: DatabaseErrorCode,
    message: string,
    options?: {
      readonly retryable?: boolean;
      readonly sqlState?: string;
      readonly cause?: unknown;
    },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'StorageError';
    this.code = code;
    this.retryable =
      options?.retryable ??
      (code === 'SERIALIZATION_FAILURE' ||
        code === 'DEADLOCK_DETECTED' ||
        code === 'CONNECTION_UNAVAILABLE');
    this.sqlState = options?.sqlState;
  }
}

export type JsonValue =
  string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export const uuidSchema = z.string().uuid();

export const conflictStrategySchema = z.enum([
  'last_write_wins',
  'manual',
  'server_wins',
  'reject',
]);

export const deviceTypeSchema = z.enum(['virtual', 'browser', 'node', 'mobile', 'external']);
export const deviceStatusSchema = z.enum(['active', 'paused', 'decommissioned']);
export const operationTypeSchema = z.enum(['create', 'update', 'delete']);
export const operationStatusSchema = z.enum(['pending', 'applied', 'conflicted', 'rejected']);
export const changeTypeSchema = z.enum(['insert', 'update', 'delete']);
export const conflictTypeSchema = z.enum([
  'concurrent_update',
  'delete_update',
  'update_delete',
  'schema_mismatch',
]);
export const conflictStatusSchema = z.enum(['open', 'resolved', 'dismissed']);
export const simulationRunStatusSchema = z.enum([
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
]);

export const createCollectionSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    slug: slugSchema,
    description: z.string().trim().max(400).nullable().optional(),
    schemaDefinition: boundedJsonObjectSchema(STORAGE_LIMITS.maxSchemaBytes).default({}),
    schemaVersion: z.number().int().min(1).max(1000).default(1),
    conflictStrategy: conflictStrategySchema.default('last_write_wins'),
  })
  .strict();

export const updateCollectionSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(400).nullable().optional(),
    schemaDefinition: boundedJsonObjectSchema(STORAGE_LIMITS.maxSchemaBytes).optional(),
    schemaVersion: z.number().int().min(1).max(1000).optional(),
    conflictStrategy: conflictStrategySchema.optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.name !== undefined ||
      v.description !== undefined ||
      v.schemaDefinition !== undefined ||
      v.schemaVersion !== undefined ||
      v.conflictStrategy !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export const sha256HexSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const pageLimitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(STORAGE_LIMITS.maxPageSize)
  .default(STORAGE_LIMITS.defaultPageSize);

/**
 * Deterministic, project-scoped change-log cursor (DB-014, DB-015).
 * Never uses wall-clock timestamps as ordering.
 */
export interface ChangeCursor {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly sequence: string; // Decimal bigint string to avoid JS 53-bit precision loss
}

export function encodeChangeCursor(cursor: ChangeCursor): string {
  if (!/^(?:0|[1-9][0-9]*)$/.test(cursor.sequence)) {
    throw new StorageError(
      'CONSTRAINT_VIOLATION',
      'Cursor sequence must be a non-negative integer.',
    );
  }
  return `${cursor.workspaceId}:${cursor.projectId}:${cursor.sequence}`;
}

export function decodeChangeCursor(
  raw: string,
  expectedWorkspaceId: string,
  expectedProjectId: string,
): ChangeCursor {
  const parts = raw.split(':');
  if (parts.length !== 3) {
    throw new StorageError('CONSTRAINT_VIOLATION', 'Malformed change-log cursor.');
  }
  const [workspaceId, projectId, sequence] = parts;
  if (!workspaceId || !projectId || !sequence) {
    throw new StorageError('CONSTRAINT_VIOLATION', 'Incomplete change-log cursor.');
  }
  if (!uuidSchema.safeParse(workspaceId).success || !uuidSchema.safeParse(projectId).success) {
    throw new StorageError('CONSTRAINT_VIOLATION', 'Invalid cursor scope identifiers.');
  }
  if (workspaceId !== expectedWorkspaceId || projectId !== expectedProjectId) {
    throw new StorageError(
      'AUTHORIZATION_DENIED',
      'Cursor scope does not match the requested workspace and project.',
    );
  }
  if (!/^(?:0|[1-9][0-9]*)$/.test(sequence)) {
    throw new StorageError(
      'CONSTRAINT_VIOLATION',
      'Cursor sequence must be a non-negative integer.',
    );
  }
  return { workspaceId, projectId, sequence };
}

// ---------------------------------------------------------------------------
// Domain Entity Contracts (decoupled from SQL/ORM models)
// ---------------------------------------------------------------------------
export interface ProjectSettingsRecord {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly settings: JsonObject;
  readonly schemaVersion: number;
  readonly updatedAt: string;
}

export interface DeviceRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly name: string;
  readonly deviceType: DeviceType;
  readonly status: DeviceStatus;
  readonly metadata: JsonObject;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly lastSeenAt: string | null;
}

export interface CollectionRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly schemaDefinition: JsonObject;
  readonly schemaVersion: number;
  readonly conflictStrategy: ConflictStrategy;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

export interface DataRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly payload: JsonObject;
  readonly revision: string;
  readonly schemaVersion: number;
  readonly createdByDeviceId: string | null;
  readonly updatedByDeviceId: string | null;
  readonly lastOperationId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
}

export interface RecordVersionRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly revision: string;
  readonly payloadSnapshot: JsonObject;
  readonly operationId: string | null;
  readonly deviceId: string | null;
  readonly schemaVersion: number;
  readonly changeType: ChangeType;
  readonly createdAt: string;
}

export interface SyncOperationRecord {
  readonly operationId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly deviceId: string | null;
  readonly operationType: OperationType;
  readonly baseRevision: string | null;
  readonly payload: JsonObject;
  readonly payloadHash: string;
  readonly protocolVersion: number;
  readonly status: OperationStatus;
  readonly resultRevision: string | null;
  readonly receivedAt: string;
  readonly processedAt: string | null;
  readonly errorCode: string | null;
}

export interface ChangeLogEntry {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly sequence: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly operationId: string | null;
  readonly changeType: ChangeType;
  readonly recordRevision: string;
  readonly payload: JsonObject;
  readonly schemaVersion: number;
  readonly committedAt: string;
}

export interface SyncCheckpointRecord {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly streamId: string;
  readonly lastAcknowledgedSequence: string;
  readonly protocolVersion: number;
  readonly updatedAt: string;
  readonly lastSuccessfulSyncAt: string | null;
}

export interface IdempotencyKeyRecord {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly operationId: string;
  readonly deviceId: string | null;
  readonly requestFingerprint: string;
  readonly responseStatus: number;
  readonly responsePayload: JsonObject;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export interface SyncConflictRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly operationId: string | null;
  readonly deviceId: string | null;
  readonly conflictType: ConflictType;
  readonly baseRevision: string | null;
  readonly serverRevision: string;
  readonly basePayload: JsonObject | null;
  readonly localPayload: JsonObject | null;
  readonly remotePayload: JsonObject | null;
  readonly status: ConflictStatus;
  readonly resolutionStrategy: ConflictStrategy | null;
  readonly resolvedBy: string | null;
  readonly createdAt: string;
  readonly resolvedAt: string | null;
}

export interface FailureScenarioRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly name: string;
  readonly description: string | null;
  readonly config: JsonObject;
  readonly schemaVersion: number;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SimulationRunRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly scenarioId: string;
  readonly seed: string;
  readonly status: SimulationRunStatus;
  readonly summary: JsonObject;
  readonly virtualDurationMs: number | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
}

export interface SimulationEventRecord {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly simulationRunId: string;
  readonly sequence: string;
  readonly virtualTimeMs: number;
  readonly eventType: string;
  readonly payload: JsonObject;
  readonly recordedAt: string;
}

export interface BenchmarkResultRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly simulationRunId: string | null;
  readonly benchmarkType: string;
  readonly configuration: JsonObject;
  readonly environmentMetadata: JsonObject;
  readonly metrics: JsonObject;
  readonly schemaVersion: number;
  readonly createdBy: string;
  readonly createdAt: string;
}

// ---------------------------------------------------------------------------
// Storage Capability & Repository Contracts (PostgreSQL vs future SQLite)
// ---------------------------------------------------------------------------
export interface StorageCapabilities {
  readonly kind: 'postgres' | 'sqlite';
  readonly authoritative: boolean;
  readonly supportsRowLevelSecurity: boolean;
  readonly supportsSerializableTransactions: boolean;
  readonly supportsCommitSafeCursorAllocation: boolean;
  readonly supportsLocalOutbox: boolean;
}

export interface CreateCollectionInput {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly schemaDefinition: JsonObject;
  readonly schemaVersion: number;
  readonly conflictStrategy: ConflictStrategy;
  readonly createdBy: string;
}

export interface UpdateCollectionInput {
  readonly name?: string;
  readonly description?: string | null;
  readonly schemaDefinition?: JsonObject;
  readonly schemaVersion?: number;
  readonly conflictStrategy?: ConflictStrategy;
}

/**
 * Active Phase 06 repository contract for collection metadata persistence.
 * Future repositories (records, versions, change_log, checkpoints, idempotency,
 * conflicts, devices, simulations, benchmarks) activate in their target phases.
 */
export interface CollectionRepository {
  listByProject(
    workspaceId: string,
    projectId: string,
    options?: { readonly includeArchived?: boolean; readonly limit?: number },
  ): Promise<CollectionRecord[]>;
  getByIdOrSlug(
    workspaceId: string,
    projectId: string,
    idOrSlug: string,
  ): Promise<CollectionRecord | null>;
  create(input: CreateCollectionInput): Promise<CollectionRecord>;
  update(
    workspaceId: string,
    projectId: string,
    collectionId: string,
    patch: UpdateCollectionInput,
  ): Promise<CollectionRecord>;
  setArchived(
    workspaceId: string,
    projectId: string,
    collectionId: string,
    archived: boolean,
  ): Promise<CollectionRecord>;
  delete(workspaceId: string, projectId: string, collectionId: string): Promise<void>;
}

export type TransactionIsolation = 'read committed' | 'repeatable read' | 'serializable';

export interface TransactionOptions {
  readonly isolation?: TransactionIsolation;
  readonly statementTimeoutMs?: number;
  readonly readOnly?: boolean;
}

export interface DatabaseDiagnostics {
  readonly status: 'ready' | 'unavailable';
  readonly checkedAt: string;
  readonly latencyMs: number | null;
  readonly requiredTablesPresent: boolean;
  readonly missingTables: readonly string[];
  readonly detail: string;
}

export * from './local.js';
