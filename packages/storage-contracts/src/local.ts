import { z } from 'zod';
import {
  STORAGE_LIMITS,
  boundedJsonObjectSchema,
  slugSchema,
  type ConflictStrategy,
  type JsonObject,
} from './shared.js';

export type PersistenceMode = 'opfs' | 'indexeddb' | 'memory' | 'node-file';

export type DatabaseLifecycleState =
  | 'uninitialized'
  | 'opening'
  | 'migrating'
  | 'ready'
  | 'closing'
  | 'closed'
  | 'recovering'
  | 'failed';

export type LocalStorageErrorCode =
  | 'STORAGE_UNSUPPORTED'
  | 'PERSISTENCE_UNAVAILABLE'
  | 'WASM_INITIALIZATION_FAILED'
  | 'WORKER_INITIALIZATION_FAILED'
  | 'WORKER_TERMINATED'
  | 'WORKER_REQUEST_TIMEOUT'
  | 'DATABASE_BUSY'
  | 'DATABASE_NOT_READY'
  | 'DATABASE_SCOPE_MISMATCH'
  | 'DATABASE_OPEN_FAILED'
  | 'DATABASE_CORRUPTED'
  | 'SAH_POOL_EXHAUSTED'
  | 'STORAGE_OWNERSHIP_CONFLICT'
  | 'SCHEMA_INCOMPATIBLE'
  | 'MIGRATION_FAILED'
  | 'TRANSACTION_FAILED'
  | 'CONSTRAINT_VIOLATION'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'DATABASE_LOCK_UNAVAILABLE'
  | 'OPERATION_OUTCOME_UNKNOWN'
  | 'ENCRYPTION_UNAVAILABLE'
  | 'ENCRYPTION_LOCKED'
  | 'ENCRYPTION_WRONG_PASSPHRASE'
  | 'ENCRYPTION_ALREADY_ENABLED'
  | 'ENCRYPTION_NOT_ENABLED'
  | 'ENCRYPTION_INVALID_ENVELOPE'
  | 'ENCRYPTION_PASSPHRASE_WEAK';

export type LocalErrorDisposition =
  'retryable' | 'non-retryable' | 'user-action' | 'recovery-required' | 'outcome-unknown';

const DEFAULT_ERROR_DISPOSITION: Readonly<Record<LocalStorageErrorCode, LocalErrorDisposition>> = {
  STORAGE_UNSUPPORTED: 'user-action',
  PERSISTENCE_UNAVAILABLE: 'user-action',
  WASM_INITIALIZATION_FAILED: 'recovery-required',
  WORKER_INITIALIZATION_FAILED: 'recovery-required',
  WORKER_TERMINATED: 'retryable',
  WORKER_REQUEST_TIMEOUT: 'outcome-unknown',
  DATABASE_BUSY: 'retryable',
  DATABASE_NOT_READY: 'retryable',
  DATABASE_SCOPE_MISMATCH: 'non-retryable',
  DATABASE_OPEN_FAILED: 'recovery-required',
  DATABASE_CORRUPTED: 'recovery-required',
  SAH_POOL_EXHAUSTED: 'recovery-required',
  STORAGE_OWNERSHIP_CONFLICT: 'user-action',
  SCHEMA_INCOMPATIBLE: 'user-action',
  MIGRATION_FAILED: 'recovery-required',
  TRANSACTION_FAILED: 'non-retryable',
  CONSTRAINT_VIOLATION: 'non-retryable',
  STORAGE_QUOTA_EXCEEDED: 'user-action',
  DATABASE_LOCK_UNAVAILABLE: 'user-action',
  OPERATION_OUTCOME_UNKNOWN: 'outcome-unknown',
  ENCRYPTION_UNAVAILABLE: 'user-action',
  ENCRYPTION_LOCKED: 'user-action',
  ENCRYPTION_WRONG_PASSPHRASE: 'user-action',
  ENCRYPTION_ALREADY_ENABLED: 'non-retryable',
  ENCRYPTION_NOT_ENABLED: 'non-retryable',
  ENCRYPTION_INVALID_ENVELOPE: 'recovery-required',
  ENCRYPTION_PASSPHRASE_WEAK: 'user-action',
};

export class LocalStorageError extends Error {
  public readonly code: LocalStorageErrorCode;
  public readonly disposition: LocalErrorDisposition;

  constructor(
    code: LocalStorageErrorCode,
    message: string,
    options?: { readonly disposition?: LocalErrorDisposition; readonly cause?: unknown },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'LocalStorageError';
    this.code = code;
    this.disposition = options?.disposition ?? DEFAULT_ERROR_DISPOSITION[code];
  }
}

export interface SerializedLocalStorageError {
  readonly code: LocalStorageErrorCode;
  readonly disposition: LocalErrorDisposition;
  readonly message: string;
}

export function serializeLocalStorageError(err: unknown): SerializedLocalStorageError {
  if (err instanceof LocalStorageError) {
    return { code: err.code, disposition: err.disposition, message: err.message };
  }
  return {
    code: 'DATABASE_OPEN_FAILED',
    disposition: 'recovery-required',
    message: 'An unexpected local storage error occurred.',
  };
}

export const scopeSegmentSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Scope identifier contains unsupported characters.');

export const localDatabaseScopeSchema = z
  .object({
    accountId: scopeSegmentSchema,
    workspaceId: scopeSegmentSchema,
    projectId: scopeSegmentSchema,
    deviceId: scopeSegmentSchema,
    isGuest: z.boolean().default(false),
  })
  .strict();

export type LocalDatabaseScope = z.infer<typeof localDatabaseScopeSchema>;

/**
 * Deterministic, collision-safe, path-traversal-proof database identifier (OFF-004).
 * Uses FNV-1a 64-bit hex digest (non-cryptographic namespace isolation only; never auth).
 * Raw emails or arbitrary paths are rejected by `scopeSegmentSchema`.
 */
export function deriveDatabaseId(scope: LocalDatabaseScope): string {
  const valid = localDatabaseScopeSchema.parse(scope);
  const namespace = valid.isGuest ? 'guest' : 'acct';
  const canonical = `${namespace}|${valid.accountId}|${valid.workspaceId}|${valid.projectId}|${valid.deviceId}`;

  // Dual 32-bit FNV-1a passes -> 16 lowercase hex chars, safe for OPFS/POSIX/Windows filenames.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `synclab-${namespace}-${hex1}${hex2}`;
}

export interface BrowserStorageCapabilities {
  readonly wasm: boolean;
  readonly workers: boolean;
  readonly opfs: boolean;
  readonly indexedDb: boolean;
  readonly webLocks: boolean;
  readonly broadcastChannel: boolean;
  readonly crossOriginIsolated: boolean;
  readonly persistentStorage: boolean | 'unknown';
}

export interface StorageQuotaInfo {
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
  readonly persisted: boolean | 'unknown';
  readonly scope: 'origin' | 'unavailable';
  readonly checkedAt: string;
}

export interface LocalResourceLimits {
  readonly maxOpenDatabases: number;
  readonly maxPendingRequests: number;
  readonly requestTimeoutMs: number;
  readonly maxRecordPayloadBytes: number;
  readonly maxQueryLimit: number;
  readonly maxBatchSize: number;
}

export const DEFAULT_LOCAL_RESOURCE_LIMITS: LocalResourceLimits = {
  maxOpenDatabases: 4,
  maxPendingRequests: 64,
  requestTimeoutMs: 10_000,
  maxRecordPayloadBytes: STORAGE_LIMITS.maxPayloadBytes,
  maxQueryLimit: STORAGE_LIMITS.maxPageSize,
  maxBatchSize: 250,
};

export interface LocalMetadata {
  readonly databaseId: string;
  readonly accountId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly schemaVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LocalCollection {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly schemaDefinition: JsonObject;
  readonly schemaVersion: number;
  readonly conflictStrategy: ConflictStrategy;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

export interface LocalRecord {
  readonly id: string;
  readonly collectionId: string;
  readonly payload: JsonObject;
  readonly localRevision: number;
  readonly serverRevision: number;
  readonly schemaVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
  readonly lastOperationId: string | null;
}

export interface LocalColumnInfo {
  readonly name: string;
  readonly type: string;
  readonly notNull: boolean;
  readonly primaryKey: boolean;
}

export interface LocalTableInfo {
  readonly name: string;
  readonly columns: readonly LocalColumnInfo[];
  readonly indexes: readonly string[];
}

export interface LocalMigrationRecord {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly appliedAt: string;
}

export interface LocalSchemaInfo {
  readonly schemaVersion: number;
  readonly tables: readonly LocalTableInfo[];
  readonly migrations: readonly LocalMigrationRecord[];
}

export interface IntegrityCheckResult {
  readonly mode: 'quick' | 'full';
  readonly ok: boolean;
  readonly detail: string;
  readonly foreignKeyIssues: number;
  readonly checkedAt: string;
}

export interface LocalDatabaseRegistryEntry {
  readonly databaseId: string;
  readonly scope: LocalDatabaseScope;
  readonly persistenceMode: PersistenceMode;
  readonly schemaVersion: number;
  readonly lifecycleState: DatabaseLifecycleState;
  readonly createdAt: string;
  readonly lastOpenedAt: string;
  readonly lastIntegrityCheck: IntegrityCheckResult | null;
}

export type EncryptionStatusState = 'disabled' | 'locked' | 'unlocked' | 'unavailable';

export interface LocalEncryptionStatus {
  readonly state: EncryptionStatusState;
  readonly algorithm: 'A256GCM' | null;
  readonly kdf: 'PBKDF2-SHA256' | null;
  readonly kdfIterations: number | null;
  readonly keyId: string | null;
  readonly scope: 'payload-columns' | null;
  readonly enabledAt: string | null;
  readonly rotatedAt: string | null;
}

export interface LocalDiagnosticsSnapshot {
  readonly pendingOperations?: number;
  readonly queueStates?: Readonly<Record<string, number>>;
  readonly databaseId: string;
  readonly persistenceMode: PersistenceMode;
  readonly lifecycleState: DatabaseLifecycleState;
  readonly schemaVersion: number;
  readonly collectionCount: number;
  readonly recordCount: number;
  readonly pageCount?: number;
  readonly pageSize?: number;
  readonly databaseSizeBytes?: number;
  readonly encryption?: LocalEncryptionStatus;
  readonly lastOperationDurationMs: number | null;
  readonly lastIntegrityCheck: IntegrityCheckResult | null;
  readonly lastError: SerializedLocalStorageError | null;
  readonly vfsName?: string;
  readonly poolCapacity?: number;
  readonly occupiedFileSlots?: number;
  readonly availableFileSlots?: number;
  readonly poolUtilizationPct?: number;
  readonly poolSafetyReserve?: number;
  readonly poolMaxCapacity?: number;
  readonly poolHealthState?: 'ok' | 'high' | 'critical' | 'exhausted';
  readonly poolRecoveryAttempts?: number;
  readonly poolLastExpandedAt?: string | null;
}

export const localCollectionInputSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().trim().min(1).max(80),
    slug: slugSchema,
    schemaDefinition: boundedJsonObjectSchema(STORAGE_LIMITS.maxSchemaBytes).default({}),
    schemaVersion: z.number().int().min(1).max(1000).default(1),
    conflictStrategy: z
      .enum(['last_write_wins', 'manual', 'server_wins', 'reject'])
      .default('last_write_wins'),
  })
  .strict();

export const localRecordInsertSchema = z
  .object({
    id: z.string().min(1).max(128),
    collectionId: z.string().min(1).max(128),
    payload: boundedJsonObjectSchema(STORAGE_LIMITS.maxPayloadBytes),
    schemaVersion: z.number().int().min(1).max(1000).default(1),
  })
  .strict();

// ---------------------------------------------------------------------------
// Versioned Web Worker Protocol (zero arbitrary SQL or JS execution)
// ---------------------------------------------------------------------------
export const WORKER_PROTOCOL_VERSION = 1 as const;

export const workerActionSchema = z.enum([
  'open',
  'close',
  'listCollections',
  'createCollection',
  'listRecords',
  'insertRecord',
  'inspectSchema',
  'verifyIntegrity',
  'getDiagnostics',
  'getTableCounts',
  'listTableRows',
  'getEncryptionStatus',
  'enableEncryption',
  'unlockEncryption',
  'lockEncryption',
  'rotateEncryptionPassphrase',
  'disableEncryption',
]);

export interface TableRowsPage {
  readonly tableName: string;
  readonly columns: readonly string[];
  readonly rows: readonly Record<string, string | number | null>[];
  readonly totalCount: number;
  readonly limit: number;
  readonly offset: number;
}

export type WorkerAction = z.infer<typeof workerActionSchema>;

export const MUTATING_WORKER_ACTIONS: ReadonlySet<WorkerAction> = new Set([
  'createCollection',
  'insertRecord',
]);

export const workerRequestSchema = z
  .object({
    requestId: z.string().min(1).max(128),
    protocolVersion: z.literal(WORKER_PROTOCOL_VERSION),
    databaseId: z.string().min(1).max(128),
    action: workerActionSchema,
    payload: z.unknown(),
  })
  .strict();

export interface WorkerRequest<T = unknown> {
  readonly requestId: string;
  readonly protocolVersion: typeof WORKER_PROTOCOL_VERSION;
  readonly databaseId: string;
  readonly action: WorkerAction;
  readonly payload: T;
}

export type WorkerResponse<T = unknown> =
  | { readonly requestId: string; readonly success: true; readonly data: T }
  | {
      readonly requestId: string;
      readonly success: false;
      readonly error: SerializedLocalStorageError;
    };
