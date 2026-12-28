import { z } from 'zod';

export type SdkLifecycleState =
  | 'created'
  | 'initializing'
  | 'ready'
  | 'starting'
  | 'running'
  | 'paused'
  | 'stopping'
  | 'stopped'
  | 'recovering'
  | 'degraded'
  | 'failed'
  | 'disposing'
  | 'disposed';

export const SDK_LIFECYCLE_TRANSITIONS: Readonly<
  Record<SdkLifecycleState, readonly SdkLifecycleState[]>
> = {
  created: ['initializing', 'disposing'],
  initializing: ['ready', 'failed', 'disposing'],
  ready: ['starting', 'paused', 'recovering', 'degraded', 'disposing'],
  starting: ['running', 'paused', 'failed', 'disposing'],
  running: ['paused', 'stopping', 'recovering', 'degraded', 'disposing'],
  paused: ['starting', 'running', 'stopping', 'disposing'],
  stopping: ['stopped', 'disposing'],
  stopped: ['starting', 'running', 'disposing'],
  recovering: ['ready', 'running', 'degraded', 'failed', 'disposing'],
  degraded: ['recovering', 'running', 'paused', 'stopping', 'disposing'],
  failed: ['recovering', 'initializing', 'disposing'],
  disposing: ['disposed'],
  disposed: [],
};

export function canTransitionSdkLifecycle(from: SdkLifecycleState, to: SdkLifecycleState): boolean {
  return SDK_LIFECYCLE_TRANSITIONS[from].includes(to);
}

export type ConflictPolicyName =
  'three-way-merge' | 'field-level-merge' | 'last-write-wins' | 'server-wins' | 'manual';

export interface CollectionDefinition<
  TName extends string = string,
  TSchema extends z.ZodType<{ readonly id: string } & Record<string, unknown>> = z.ZodType<
    { readonly id: string } & Record<string, unknown>
  >,
> {
  readonly name: TName;
  readonly schema: TSchema;
  readonly schemaVersion: number;
  readonly conflictPolicy: ConflictPolicyName;
}

/**
 * Defines a runtime-validated, type-safe SyncLab collection (`SDK-004`, `SDK-005`).
 */
export function defineCollection<
  TName extends string,
  TSchema extends z.ZodType<{ readonly id: string } & Record<string, unknown>>,
>(definition: CollectionDefinition<TName, TSchema>): CollectionDefinition<TName, TSchema> {
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(definition.name)) {
    throw new Error(`Collection name "${definition.name}" must match ^[a-z][a-z0-9_-]{1,63}$.`);
  }
  if (!Number.isInteger(definition.schemaVersion) || definition.schemaVersion < 1) {
    throw new Error('schemaVersion must be a positive integer.');
  }
  return Object.freeze({ ...definition });
}

export interface AdapterCapabilities {
  readonly durablePersistence: boolean;
  readonly atomicTransactions: boolean;
  readonly crossCollectionTransactions: boolean;
  readonly workerIsolation: boolean;
  readonly multiInstanceOwnership: boolean;
  readonly indexedQueries: boolean;
  readonly integrityVerification: boolean;
  readonly storageSizeObservation: boolean;
}

export interface StoredRecordEnvelope {
  readonly id: string;
  readonly collection: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly revision: number;
  readonly deleted: boolean;
  readonly updatedAt: string;
}

export type MutationOutcomeStatus =
  | 'locally_committed'
  | 'pending_sync'
  | 'acknowledged'
  | 'conflicted'
  | 'rejected'
  | 'outcome_unknown';

export interface PendingOperationRecord {
  readonly operationId: string;
  readonly idempotencyKey: string;
  readonly collection: string;
  readonly recordId: string;
  readonly opType: 'create' | 'update' | 'remove';
  readonly baseRevision: number;
  readonly nextRevision: number;
  readonly payload: Readonly<Record<string, unknown>> | null;
  readonly fingerprint: string;
  readonly status: MutationOutcomeStatus;
  readonly createdAt: string;
  readonly attempts: number;
}

export interface StorageScope {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly replicaId: string;
  readonly accountId: string | null;
}

export interface CollectionQueryOptions {
  readonly filter?: Readonly<Record<string, string | number | boolean | null>>;
  readonly limit?: number;
  readonly offset?: number;
  readonly includeDeleted?: boolean;
}

export interface SdkConflictRecord {
  readonly conflictId: string;
  readonly collection: string;
  readonly recordId: string;
  readonly localRevision: number;
  readonly remoteRevision: number;
  readonly localPayload: Readonly<Record<string, unknown>> | null;
  readonly remotePayload: Readonly<Record<string, unknown>> | null;
  readonly status: 'open' | 'resolved';
  readonly detectedAt: string;
}

export interface SdkStorageAdapter {
  readonly adapterId: string;
  readonly adapterVersion: string;
  readonly capabilities: AdapterCapabilities;
  initialize(scope: StorageScope): Promise<void>;
  get(collection: string, id: string): Promise<StoredRecordEnvelope | null>;
  list(
    collection: string,
    options?: CollectionQueryOptions,
  ): Promise<readonly StoredRecordEnvelope[]>;
  applyAtomicMutation(input: {
    readonly record: StoredRecordEnvelope;
    readonly operation: PendingOperationRecord;
  }): Promise<{ readonly duplicate: boolean }>;
  listPendingOperations(): Promise<readonly PendingOperationRecord[]>;
  updateOperationStatus(
    operationId: string,
    status: MutationOutcomeStatus,
    incrementAttempt?: boolean,
  ): Promise<void>;
  getCheckpoint(): Promise<string | null>;
  setCheckpoint(cursor: string): Promise<void>;
  listConflicts(): Promise<readonly SdkConflictRecord[]>;
  recordConflict(conflict: SdkConflictRecord): Promise<void>;
  resolveConflictRecord(conflictId: string, resolvedRecord: StoredRecordEnvelope): Promise<void>;
  verifyIntegrity(): Promise<{ readonly ok: boolean; readonly detail: string }>;
  dispose(): Promise<void>;
}

export interface TransportPushOutcome {
  readonly operationId: string;
  readonly status: 'acknowledged' | 'conflicted' | 'rejected' | 'outcome_unknown';
  readonly authoritativeRevision?: number;
  readonly conflict?: SdkConflictRecord;
  readonly reason?: string;
}

export interface TransportPullResponse {
  readonly changes: readonly StoredRecordEnvelope[];
  readonly nextCursor: string;
}

export interface SdkTransportAdapter {
  readonly adapterId: string;
  readonly protocolVersion: string;
  push(
    operations: readonly PendingOperationRecord[],
    context: {
      readonly scope: StorageScope;
      readonly accessToken: string | null;
      readonly signal?: AbortSignal | undefined;
    },
  ): Promise<readonly TransportPushOutcome[]>;
  pull(
    cursor: string | null,
    context: {
      readonly scope: StorageScope;
      readonly accessToken: string | null;
      readonly signal?: AbortSignal | undefined;
    },
  ): Promise<TransportPullResponse>;
  lookupReceipt?(
    operationId: string,
    context: { readonly scope: StorageScope; readonly accessToken: string | null },
  ): Promise<TransportPushOutcome | null>;
}

export type AuthStateListener = (state: {
  readonly accountId: string | null;
  readonly accessToken: string | null;
}) => void;

export interface SdkAuthProvider {
  getAccessToken(): Promise<string | null>;
  refreshAccessToken?(): Promise<string | null>;
  subscribe?(listener: AuthStateListener): () => void;
}

export type PluginLifecycleState =
  'registered' | 'validating' | 'initializing' | 'active' | 'failed' | 'disposing' | 'disposed';

export interface PluginContext {
  readonly scope: StorageScope;
  readonly sdkVersion: string;
  subscribe<T extends SdkEventType>(event: T, listener: SdkEventListener<T>): () => void;
}

export interface SyncPlugin {
  readonly name: string;
  readonly version: string;
  readonly dependencies?: readonly string[];
  readonly optional?: boolean;
  setup(context: PluginContext): void | Promise<void>;
  dispose?(): void | Promise<void>;
}

export interface PluginSnapshot {
  readonly name: string;
  readonly version: string;
  readonly state: PluginLifecycleState;
  readonly dependencies: readonly string[];
  readonly optional: boolean;
  readonly errorMessage: string | null;
}

export interface SdkEventMap {
  readonly status: {
    readonly lifecycle: SdkLifecycleState;
    readonly pendingCount: number;
    readonly checkpoint: string | null;
  };
  readonly operation: {
    readonly operationId: string;
    readonly collection: string;
    readonly recordId: string;
    readonly status: MutationOutcomeStatus;
  };
  readonly conflict: SdkConflictRecord;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly correlationId: string | null;
  };
}

export type SdkEventType = keyof SdkEventMap;
export type SdkEventListener<T extends SdkEventType> = (payload: SdkEventMap[T]) => void;

export interface SyncClientConfig<
  TCollections extends readonly CollectionDefinition[] = readonly CollectionDefinition[],
> {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly replicaId: string;
  readonly accountId?: string | null;
  readonly storage: SdkStorageAdapter;
  readonly transport: SdkTransportAdapter;
  readonly auth?: SdkAuthProvider;
  readonly collections: TCollections;
  readonly plugins?: readonly SyncPlugin[];
  readonly requiredCapabilities?: readonly (keyof AdapterCapabilities)[];
  readonly maxQueryLimit?: number;
}

export const clientScopeSchema = z
  .object({
    workspaceId: z.string().min(1).max(128),
    projectId: z.string().min(1).max(128),
    replicaId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{1,63}$/),
    accountId: z.string().min(1).max(128).nullable(),
  })
  .strict();

export interface SdkMethodMeta {
  readonly name: string;
  readonly signature: string;
  readonly stability: 'stable' | 'experimental';
  readonly description: string;
}

export const SDK_METHOD_REGISTRY: readonly SdkMethodMeta[] = [
  {
    name: 'createSyncClient',
    signature: 'createSyncClient(config: SyncClientConfig): SyncClient',
    stability: 'experimental',
    description:
      'Constructs an isolated client instance without global singletons or side effects.',
  },
  {
    name: 'client.initialize',
    signature: 'initialize(): Promise<void>',
    stability: 'experimental',
    description:
      'Negotiates adapter capabilities, initializes storage scope, and activates plugins.',
  },
  {
    name: 'client.collection.create',
    signature: 'collection(name).create(input, options?): Promise<MutationResult>',
    stability: 'experimental',
    description:
      'Validates payload, computes canonical SHA-256 fingerprint, and commits local+outbox atomically.',
  },
  {
    name: 'client.sync',
    signature: 'sync(options?): Promise<SyncExecutionSummary>',
    stability: 'experimental',
    description: 'Deduplicates concurrent calls and executes push followed by incremental pull.',
  },
  {
    name: 'client.conflicts.resolve',
    signature: 'conflicts.resolve(input): Promise<StoredRecordEnvelope>',
    stability: 'experimental',
    description:
      'Resolves an open conflict explicitly through versioned evidence rather than raw overwrite.',
  },
  {
    name: 'client.consistency.createManifest',
    signature: 'consistency.createManifest(collection): Promise<CollectionManifest>',
    stability: 'experimental',
    description: 'Computes deterministic SHA-256 record manifest across local collection state.',
  },
  {
    name: 'client.dispose',
    signature: 'dispose(): Promise<void>',
    stability: 'experimental',
    description:
      'Idempotently unsubscribes listeners, disposes plugins, and releases adapter handles.',
  },
];

export interface RuntimeCompatibilityRow {
  readonly runtime: string;
  readonly adapter: string;
  readonly status: 'verified_local' | 'planned' | 'not_supported';
  readonly notes: string;
}

export const SDK_RUNTIME_COMPATIBILITY_MATRIX: readonly RuntimeCompatibilityRow[] = [
  {
    runtime: 'Node.js >= 22 LTS',
    adapter: 'SQLite / @synclab/sdk',
    status: 'verified_local',
    notes: 'Verified via Vitest and external tarball import on Node v24.18.0.',
  },
  {
    runtime: 'Testing (non-durable)',
    adapter: '@synclab/sdk/testing',
    status: 'verified_local',
    notes: 'Explicitly non-durable in-memory adapter for unit & conformance tests only.',
  },
  {
    runtime: 'Browser (Chromium)',
    adapter: 'SQLite WASM + OPFS',
    status: 'planned',
    notes: 'Root SDK is SSR-safe and browser-compatible; OPFS E2E blocked pending Playwright.',
  },
  {
    runtime: 'Next.js / SSR',
    adapter: '@synclab/sdk root import',
    status: 'verified_local',
    notes: 'Zero window/document/navigator/node: access during module evaluation.',
  },
  {
    runtime: 'React Hooks SDK',
    adapter: 'Phase 33 package',
    status: 'planned',
    notes: 'Framework-specific React provider and hooks deferred to Phase 33.',
  },
  {
    runtime: 'React Native / Expo',
    adapter: 'Expo SQLite bridge',
    status: 'not_supported',
    notes: 'Future extension; do not advertise native mobile support yet.',
  },
];
