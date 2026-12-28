export const DATASET_FORMAT_VERSION = 1 as const;
export const SCHEMA_FORMAT_VERSION = 1 as const;

export const FORBIDDEN_PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const DATASET_LIMITS = {
  maxFieldsPerSchema: 64,
  maxConstraintsPerSchema: 32,
  maxIndexesPerSchema: 16,
  maxNestingDepth: 4,
  maxArrayLength: 500,
  maxStringLength: 16_384,
  maxPayloadBytes: 65_536,
  maxImportFileBytes: 5_242_880, // 5 MiB
  maxImportRows: 10_000,
  maxBulkBatchSize: 250,
  maxSyntheticRecordsPerRun: 10_000,
  maxQueryPageSize: 200,
} as const;

export type DatasetStatus = 'active' | 'archived';

export type DomainType =
  | 'generic'
  | 'inventory'
  | 'financial-ledger'
  | 'task-management'
  | 'notes'
  | 'contacts'
  | 'distributed-counter';

export type SchemaLifecycleState = 'draft' | 'validated' | 'published' | 'deprecated' | 'archived';

export type FieldType =
  | 'string'
  | 'long_text'
  | 'boolean'
  | 'integer'
  | 'exact_decimal'
  | 'monetary'
  | 'date'
  | 'datetime'
  | 'enum'
  | 'uuid'
  | 'record_ref'
  | 'array'
  | 'object'
  | 'json'
  | 'crdt_g_counter'
  | 'crdt_pn_counter';

export type SupportedFormat =
  'email_synthetic' | 'iso_date' | 'iso_datetime' | 'uuid' | 'sku' | 'currency_code';

export interface FieldDefinition {
  readonly name: string;
  readonly label: string;
  readonly type: FieldType;
  readonly required: boolean;
  readonly nullable?: boolean;
  readonly immutable?: boolean;
  readonly readOnly?: boolean;
  readonly defaultValue?: unknown;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly enumValues?: readonly string[];
  readonly format?: SupportedFormat;
  readonly refCollectionId?: string;
  readonly currencyCode?: string;
  readonly maxArrayLength?: number;
  readonly itemType?: Exclude<FieldType, 'object' | 'array'>;
  readonly nestedFields?: readonly FieldDefinition[];
  readonly deprecated?: boolean;
}

export interface ConstraintDefinition {
  readonly constraintId: string;
  readonly kind: 'unique' | 'non_negative' | 'positive' | 'reference' | 'domain_invariant';
  readonly fields: readonly string[];
  readonly description: string;
}

export interface IndexDefinition {
  readonly indexId: string;
  readonly fields: readonly string[];
  readonly unique: boolean;
}

export interface CollectionSchemaV1 {
  readonly collectionId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly schemaVersion: number;
  readonly formatVersion: typeof SCHEMA_FORMAT_VERSION;
  readonly lifecycle: SchemaLifecycleState;
  readonly domainType: DomainType;
  readonly conflictPolicyId: string | null;
  readonly fields: readonly FieldDefinition[];
  readonly constraints: readonly ConstraintDefinition[];
  readonly indexes: readonly IndexDefinition[];
  readonly createdAt: string;
  readonly publishedAt: string | null;
}

export interface DatasetDefinition {
  readonly datasetId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly name: string;
  readonly description: string;
  readonly templateId: DomainType | null;
  readonly templateVersion: number | null;
  readonly status: DatasetStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface ValidationOutcome {
  readonly valid: boolean;
  readonly issues: readonly ValidationIssue[];
}

export type SchemaCompatibilityClass =
  | 'compatible'
  | 'compatible_with_defaults'
  | 'requires_migration'
  | 'breaking'
  | 'unsupported'
  | 'requires_manual_review';

export interface SchemaCompatibilityFinding {
  readonly fieldName: string;
  readonly classification: SchemaCompatibilityClass;
  readonly reason: string;
  readonly recommendedAction: string;
}

export interface SchemaCompatibilityReport {
  readonly collectionId: string;
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly overall: SchemaCompatibilityClass;
  readonly findings: readonly SchemaCompatibilityFinding[];
}

export type MigrationTransformKind =
  | 'add_optional_field'
  | 'add_field_with_default'
  | 'rename_field'
  | 'convert_compatible_type'
  | 'deprecate_field'
  | 'remove_field';

export interface MigrationTransform {
  readonly kind: MigrationTransformKind;
  readonly fieldName: string;
  readonly targetFieldName?: string;
  readonly targetType?: FieldType;
  readonly defaultValue?: unknown;
}

export interface SchemaMigrationPlan {
  readonly planId: string;
  readonly collectionId: string;
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly transforms: readonly MigrationTransform[];
  readonly compatibility: SchemaCompatibilityReport;
  readonly affectedRecordCount: number;
  readonly invalidRecordCount: number;
  readonly pendingOperationCount: number;
  readonly preservesPendingOperations: true;
  readonly preservesOperationFingerprints: true;
  readonly recoveryActions: readonly string[];
  readonly estimatedDurationMs: number;
}

export type RecordOrigin = 'user' | 'synthetic' | 'imported' | 'migrated';

export interface DatasetRecord {
  readonly recordId: string;
  readonly collectionId: string;
  readonly schemaVersion: number;
  readonly origin: RecordOrigin;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly localRevision: number;
  readonly serverRevision: number;
  readonly deletedAt: string | null;
  readonly updatedAt: string;
  readonly deviceId: string;
  readonly syncState: 'synced' | 'pending' | 'conflicted' | 'rejected';
}

export type BulkAtomicityMode = 'all_or_nothing' | 'per_record' | 'chunk_transaction' | 'async_job';

export type BulkJobLifecycleState =
  | 'created'
  | 'validating'
  | 'ready'
  | 'running'
  | 'pause-requested'
  | 'cancel-requested'
  | 'completed'
  | 'partially-completed'
  | 'failed'
  | 'interrupted'
  | 'recovery-required';

export type ImportDuplicatePolicy = 'reject' | 'skip' | 'create_new' | 'update' | 'manual_review';

export interface DatasetSnapshotV1 {
  readonly snapshotId: string;
  readonly formatVersion: typeof DATASET_FORMAT_VERSION;
  readonly datasetId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly schemaVersion: number;
  readonly consistencyBoundary: 'device_local' | 'authoritative_checkpoint';
  readonly checkpointCursor: string | null;
  readonly recordCount: number;
  readonly tombstoneCount: number;
  readonly checksumSha256: string;
  readonly generatorSeed: string | null;
  readonly records: readonly DatasetRecord[];
  readonly createdAt: string;
}

export interface DatasetStatisticsSnapshot {
  readonly scope: 'local' | 'authoritative';
  readonly totalRecords: number;
  readonly activeRecords: number;
  readonly tombstonedRecords: number;
  readonly pendingOperations: number;
  readonly rejectedOperations: number;
  readonly unresolvedConflicts: number;
  readonly schemaVersion: number;
  readonly estimatedPayloadBytes: number;
  readonly lastSyncObservedAt: string | null;
}
