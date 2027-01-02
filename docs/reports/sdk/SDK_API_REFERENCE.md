# SyncLab SDK — Public API Reference

Extracted directly from the built TypeScript declaration files (`packages/sdk/dist/*.d.ts`), [`packages/sdk/src/generated.ts`](../../../packages/sdk/src/generated.ts), [`packages/react/src/index.ts`](../../../packages/react/src/index.ts), and [`apps/cli/src/contracts.ts`](../../../apps/cli/src/contracts.ts).

- **Package Version:** `0.1.0-alpha.1` (`private: true`, all client methods currently labeled `experimental` in `SDK_METHOD_REGISTRY`).

## 1. Entry Point: `@synclab/sdk`

Source declarations: [`packages/sdk/dist/index.d.ts`](../../../packages/sdk/dist/index.d.ts)

### Factory & Schema Definition

```ts
export function createSyncClient<const TCollections extends readonly CollectionDefinition[]>(
  config: SyncClientConfig<TCollections>,
): SyncClient<TCollections>;

export function defineCollection<
  TName extends string,
  TSchema extends z.ZodType<{ readonly id: string } & Record<string, unknown>>,
>(definition: CollectionDefinition<TName, TSchema>): CollectionDefinition<TName, TSchema>;

export function canTransitionSdkLifecycle(
  from: SdkLifecycleState,
  to: SdkLifecycleState,
): boolean;

export function isSdkError(error: unknown): error is SdkError;
export function toSdkError(error: unknown, fallbackCode?: SdkErrorCode): SdkError;
```

- `defineCollection` requires name matching `/^[a-z][a-z0-9_-]{1,63}$/`, `schemaVersion` integer `1..1000`, Zod schema with `safeParse`, and `conflictPolicy` in `'three-way-merge' | 'field-level-merge' | 'last-write-wins' | 'server-wins' | 'manual'`.
- `createSyncClient` validates config synchronously **without opening storage** and maintains **zero global mutable singletons**.

### `SyncClient<TCollections>` Methods

| Method | Signature | Side Effects / Constraints |
| :--- | :--- | :--- |
| `initialize()` | `initialize(): Promise<void>` | Opens scoped storage, checks `requiredCapabilities`, activates plugins, attaches `auth.subscribe` and `subscribeWakeups`. Concurrent callers share the promise. |
| `start()` | `start(): Promise<void>` | Transitions to `running` and coalesces an initial wakeup notification. Starts no polling loop. |
| `pause()` | `pause(): void` | Transitions to `paused`, aborts active sync; local edits stay enabled. |
| `resume()` | `resume(): Promise<void>` | Alias of `start()`; transitions back to `running`. |
| `stop()` | `stop(): void` | Transitions to `stopped`, aborts active sync; preserves outbox queue. |
| `dispose()` | `dispose(): Promise<void>` | Idempotent permanent teardown. Awaits pending init/sync/writes, unsubscribes, disposes plugins and storage, clears listeners. |
| `getStatus()` | `getStatus(): Promise<SyncClientStatus>` | Returns `sdkVersion`, `lifecycle`, `scope`, `storageAdapterId`, `durablePersistence`, `pendingCount`, `openConflictsCount`, `checkpoint`, `activeSubscriptions`, `plugins`. |
| `getDiagnostics()` | `getDiagnostics(): Promise<SyncClientStatus>` | Same as `getStatus()` plus structured-cloned `metrics` (`initializationMs`, `lastMutationMs`, `lastCycleMs`, `committed`, `storageErrors`, `lastCycle`). |
| `getPendingOperations(options?)` | `getPendingOperations(options?: { readonly limit?: number; readonly offset?: number; }): Promise<readonly PendingOperationRecord[]>` | Returns page of outbox records (`limit` `1..500`, default `500`). Note: SQLite view includes acknowledged history; use `getStatus().pendingCount` for active count. |
| `collection(name)` | `collection<TName extends TCollections[number]['name']>(name: TName): TypedCollectionHandle<...>` | Returns typed handle for registered collection; throws `VALIDATION_FAILED` for unknown names. |
| `sync(options?)` | `sync(options?: { readonly signal?: AbortSignal }): Promise<SyncExecutionSummary>` | Runs bounded push batch then pull pages (single-flight). |
| `push(options?)` | `push(options?: { readonly signal?: AbortSignal }): Promise<SyncExecutionSummary>` | Runs bounded push batch and reconciles receipts. |
| `pull(options?)` | `pull(options?: { readonly signal?: AbortSignal }): Promise<SyncExecutionSummary>` | Applies incremental pull pages and commits checkpoint atomically. |
| `subscribe(event, listener)` | `subscribe<T extends SdkEventType>(event: T, listener: SdkEventListener<T>): () => void` | Events: `'status' \| 'operation' \| 'change' \| 'conflict' \| 'error'`. Listener errors are isolated. Returns unsubscribe function. |
| `conflicts.list()` | `list(): Promise<readonly SdkConflictRecord[]>` | Lists stored conflict evidence. |
| `conflicts.get(conflictId)` | `get(conflictId: string): Promise<SdkConflictRecord \| null>` | Finds one conflict by ID. |
| `conflicts.resolve(input)` | `resolve(input: { readonly conflictId: string; readonly resolvedData: Readonly<Record<string, unknown>>; }): Promise<StoredRecordEnvelope>` | Validates merged payload against collection schema and delegates resolution to adapter. |
| `consistency.createManifest(name)` | `createManifest(collectionName: TCollections[number]['name']): Promise<CollectionManifest>` | Computes SHA-256 digest over up to `10,000` local records + tombstones in ID order. Local revisions only. |

### `TypedCollectionHandle<TRecord>` Methods

| Method | Signature | Behavior |
| :--- | :--- | :--- |
| `get(id)` | `get(id: string): Promise<StoredRecordEnvelope \| null>` | Reads single record including `revision` and `deleted`. |
| `list(options?)` | `list(options?: CollectionQueryOptions): Promise<readonly StoredRecordEnvelope[]>` | Bounded query (`limit <= maxQueryLimit`); tombstones hidden unless `includeDeleted: true`. |
| `create(input, options?)` | `create(input: TRecord, options?: MutationOptions): Promise<MutationResult>` | Validates with Zod, commits record + outbox op atomically (`baseRevision: 0`). |
| `update(id, changes, options?)` | `update(id: string, changes: Partial<Omit<TRecord, 'id'>>, options?: MutationOptions): Promise<MutationResult>` | Reads current non-deleted record, checks `expectedRevision`, validates merged object, commits atomically. |
| `remove(id, options?)` | `remove(id: string, options?: MutationOptions): Promise<MutationResult>` | Commits tombstone (`deleted: true`, `payload: null`) and enqueues deletion. |
| `subscribe(listener)` | `subscribe(listener: (event: SdkEventMap['operation']) => void): () => void` | Filters `'operation'` events to this collection. |

### Exported Constants & Classes

- `SDK_PACKAGE`, `SDK_VERSION` (`'0.1.0-alpha.1'`), `SDK_ERROR_SCHEMA_VERSION` (`1`)
- `SDK_ERROR_CODES` (18 codes), `SDK_ERROR_METADATA`
- `SDK_LIFECYCLE_TRANSITIONS` (13 states), `SDK_METHOD_REGISTRY`, `SDK_RUNTIME_COMPATIBILITY_MATRIX`
- `clientScopeSchema` (Zod strict object), `PluginHost`, `SdkError`

### Complete Structured Error Catalog (18 Codes)

| Error Code | Category | Retryable | Recommended Action |
| :--- | :--- | :---: | :--- |
| `CONFIGURATION_INVALID` | configuration | No | Fix invalid client configuration fields before calling `createSyncClient()`. |
| `CLIENT_NOT_INITIALIZED` | lifecycle | No | Call `await client.initialize()` before using collections or sync. |
| `CLIENT_DISPOSED` | lifecycle | No | Create a new `SyncClient` instance; disposed clients cannot be reused. |
| `AUTHENTICATION_REQUIRED` | authentication | No | Sign in or refresh the access token via your `AuthProvider`. |
| `AUTHORIZATION_DENIED` | authorization | No | Verify workspace membership and RBAC permissions for this scope. |
| `STORAGE_UNAVAILABLE` | storage | Yes | Verify local storage availability and retry initialization. |
| `STORAGE_CAPABILITY_MISSING` | capability | No | Provide a storage adapter declaring all required capabilities. |
| `STORAGE_INTEGRITY_FAILURE` | storage | No | Inspect local storage health and run recovery diagnostics. |
| `VALIDATION_FAILED` | validation | No | Ensure the record payload satisfies the collection schema. |
| `REVISION_CONFLICT` | conflict | No | Re-read the latest revision or submit a conflict resolution plan. |
| `NETWORK_UNAVAILABLE` | transport | Yes | Keep mutations queued locally and sync when connectivity returns. |
| `REQUEST_TIMEOUT` | transport | Yes | Reconcile pending receipt before retrying mutations. |
| `OUTCOME_UNKNOWN` | recovery | No | Preserve the original `operationId` and query receipt status; never resubmit as a new mutation. |
| `PROTOCOL_INCOMPATIBLE` | protocol | No | Upgrade the SDK or API gateway to a compatible sync protocol version. |
| `SCHEMA_INCOMPATIBLE` | protocol | No | Apply a compatible collection schema migration before syncing. |
| `RESOURCE_LIMIT_EXCEEDED` | resource | No | Reduce batch size, payload size, or active query limit. |
| `OPERATION_CANCELLED` | lifecycle | No | Verify whether a local commit already completed; cancellation never implies server rollback. |
| `PLUGIN_INITIALIZATION_FAILED` | plugin | No | Inspect plugin dependencies, version compatibility, and setup errors. |

## 2. Entry Point: `@synclab/sdk/testing`

Source declarations: [`packages/sdk/dist/testing/index.d.ts`](../../../packages/sdk/dist/testing/index.d.ts)

```ts
export declare const NON_DURABLE_CAPABILITIES: AdapterCapabilities;
export declare function createInMemoryStorageAdapter(): SdkStorageAdapter;
export interface MockTransportOptions {
  readonly failPush?: boolean;
  readonly injectConflictForRecordId?: string;
}
export declare function createMockTransportAdapter(
  options?: MockTransportOptions,
): SdkTransportAdapter;
export interface ConformanceSuiteResult {
  readonly adapterName: string;
  readonly passed: number;
  readonly failed: readonly string[];
}
export declare function runStorageAdapterConformanceSuite(
  adapterName: string,
  createAdapter: () => SdkStorageAdapter,
): Promise<ConformanceSuiteResult>;
```

**Warning:** Explicitly non-durable; for unit/conformance tests and isolated lab demos only (`SDK-018`).

## 3. Entry Point: `@synclab/sdk/sqlite`

Source declarations: [`packages/sdk/dist/sqlite.d.ts`](../../../packages/sdk/dist/sqlite.d.ts)

```ts
export type ReplicaConfig<T extends readonly CollectionDefinition[]> = Omit<
  SyncClientConfig<T>,
  'storage' | 'transport' | 'accountId' | 'auth'
> & {
  accountId: string;
  collectionIds: Readonly<Record<T[number]['name'], string>>;
  policy: () => MutationPolicyContext;
  connection?: {
    baseUrl: string;
    auth: SdkAuthProvider;
    fetchImpl?: typeof fetch;
    maxRetries?: number;
  };
};
export interface ReplicaSession {
  stores: ReplicaStores;
  close: () => void;
}
export type ReplicaOpener = (scope: MutationContext) => Promise<ReplicaSession>;
export declare function createSqliteClient<const T extends readonly CollectionDefinition[]>(
  options: ReplicaConfig<T>,
  open: ReplicaOpener,
): SyncClient<T>;
```

**Preconditions:** UUIDs required for `accountId`, `workspaceId`, `projectId`, `replicaId`, every `collectionIds` entry, and every record/operation ID. Every collection must use `conflictPolicy: 'manual'`. When `connection` is supplied, `baseUrl` must be `https:` (or `http:` for `localhost`/`127.0.0.1` only) with no credentials, query string, or hash.

## 4. Entry Point: `@synclab/sdk/node`

Source declarations: [`packages/sdk/dist/node.d.ts`](../../../packages/sdk/dist/node.d.ts)

```ts
export declare function createNodeSyncClient<const T extends readonly CollectionDefinition[]>(
  options: ReplicaConfig<T> & { rootDir: string },
): SyncClient<T>;
```

Opens `NodeSqliteAdapter` in `node-file` mode under `options.rootDir`, runs `verifyIntegrity()`, and mounts `openReplicaStores(scope, adapter.createMutationStore())`. Verified on Node.js `24.18.0` on Windows.

## 5. Entry Point: `@synclab/sdk/crdt`

Source declarations: [`packages/sdk/dist/crdt.d.ts`](../../../packages/sdk/dist/crdt.d.ts)

```ts
export {
  G_COUNTER_V1,
  PN_COUNTER_V1,
  G_SET_V1,
  OR_SET_V1,
  LWW_REGISTER_V1,
  CRDT_MAP_V1,
  createGCounterType,
  createPNCounterType,
  createGSetType,
  createORSetType,
} from '@synclab/algorithms';
```

## 6. Companion Package: `@synclab/react`

Source: [`packages/react/src/index.ts`](../../../packages/react/src/index.ts)

- **Components:** `SyncProvider` (`ownership = 'external' | 'provider'`, `autoInitialize`, `autoStart`, `onDisposeError`), `SyncStatus` (render-prop), `SyncErrorBoundary`
- **Store:** `createSyncExternalStore`, `SERVER_SYNC_SNAPSHOT`, `REACT_SDK_VERSION`, `createInitialSubscriptionModel`, `applySubscriptionModelEvent`
- **Hooks (`REACT_HOOK_REGISTRY`, 11 hooks):** `useSyncClient`, `useSyncStatus(selector?)`, `useSyncLifecycle`, `useOfflineState`, `useSyncEvent`, `useSyncActions`, `useCollection(name, options?)`, `useRecord(collection, id)`, `useMutation(collection)`, `usePendingOperations`, `useConflicts`

## 7. Companion Package: `@synclab/cli` (`apps/cli`)

Source: [`apps/cli/src/contracts.ts`](../../../apps/cli/src/contracts.ts)

- **11 Commands:** `doctor`, `init <name>`, `config validate`, `config show`, `device list`, `sync run`, `sync status`, `auth status`, `benchmark run <id>`, `verify convergence`, `completion <bash|zsh|fish|powershell>`
- **Formats:** `text` | `json` | `ndjson` (`stdout` strictly separated from `stderr`; `BigInt`-safe decimal strings)
- **Exit Codes:** `0` ok, `1` unexpected, `2` invalid args/config, `3` auth required, `4` authz denied, `5` storage unavailable, `6` network failure, `7` conflict, `8` assertion failure, `9` regression violation, `10` inconclusive, `11` resource limit, `12` incompatible, `130` interrupted
