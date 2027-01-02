# SyncLab SDK — Ecosystem Integration Report

This report maps how `@synclab/sdk` integrates across SyncLab's packages, API gateway, database, browser workers, SDK Explorer, and Studios — clearly distinguishing **real runtime integration** from **isolated laboratory paths** and **missing integrations**.

## 1. Cross-Module Integration Matrix

| Surface / Module | Integration Status | Mechanism & Evidence | Honest Limits |
| :--- | :--- | :--- | :--- |
| `@synclab/core` mutation/queue/sync engines | **Implemented & verified** | `createSqliteClient` instantiates `LocalMutationEngine`, `PersistentQueueEngine`, `PushSyncEngine`, `PullSyncEngine`, `SnapshotBootstrapEngine` | Persistent path enforces `conflictPolicy: 'manual'` only |
| `@synclab/sqlite-adapter` (Node file SQLite) | **Implemented & verified (Node 24)** | `createNodeSyncClient` opens `NodeSqliteAdapter` (`node-file`) + `openReplicaStores` temp-table triggers | Single writer per replica; no local DB encryption |
| `@synclab/sqlite-adapter` (Browser WASM/OPFS) | **Experimental (Chromium/Firefox)** | [`apps/web/src/features/sdk/lab.worker.ts`](../../../apps/web/src/features/sdk/lab.worker.ts) uses `BrowserSqliteSession.open` with Web Locks `ifAvailable: true` | Windows WebKit 26 lacks `createSyncAccessHandle`; OPFS subject to browser eviction |
| `@synclab/api` Fastify push/pull/bootstrap | **Implemented & verified (local PG + hosted)** | `HttpSyncTransport` + `createDispatcher`; gateway enforces active device check and 60s idle budget on validated multi-op pushes | In-memory API backend has no device registration DB |
| Supabase Auth & session lifecycle | **Verified (prior hosted password test)** | `node-example.ts` `connectSupabase()` binds `getAccessToken`, `refreshAccessToken`, and `onAuthStateChange` → `dispose()` | Google OAuth not exercised by automated hosted verifier |
| Supabase Realtime wakeups | **Verified (prior hosted test)** | `connectSupabase()` subscribes to `change_log` `INSERT` filtered by `project_id`, feeds `RealtimeWakeupCoalescer` | SDK itself never creates a Supabase subscription automatically |
| Supabase PostgreSQL RLS | **Verified read-only (2027-01-02)** | `69/69` `public` tables have RLS enabled (`tables_without_rls: null`) | Static/aggregate check confirms RLS enabled; policy logic verified by prior hosted verifier |
| `@synclab/react` | **Experimental, unit & SSR verified** | `SyncProvider` (`useSyncExternalStore`, `ownership="external"` default, StrictMode microtask guard) + 11 hooks | Requires manual `client` creation; no React Native storage bridge |
| `@synclab/cli` (`apps/cli`) | **Implemented & verified (local)** | `doctor`, `init`, `config`, `benchmark run`, `completion`, plus `sdk-runner.ts` for `auth status`/`sync status`/`sync run` | Connected sync restricted to `tasks` v1 schema; no interactive login/token refresh |
| SDK Explorer (`/sdk/*`) | **Implemented & verified (lab-isolated)** | Uses `DocsLayout`, `@synclab/ui`, `localLab()` (memory+mock) and optional isolated OPFS worker | **Cannot** write to real workspaces; `evidence.json` is a static manual snapshot |
| Sync/Conflict/Mutation/Queue Studios | **Disconnected across runtimes (BLOCKED)** | Shared underlying core engines and schemas | Studios cannot automatically inspect external Node SDK processes or isolated lab OPFS workers |
| CRDT Studio / `@synclab/sdk/crdt` | **Algorithm-only re-export** | Re-exports 6 CRDT types from `@synclab/algorithms` | Not wired into durable SQLite/PostgreSQL record sync |
| Causality Studio / logical clocks | **Isolated from SDK client** | `@synclab/algorithms` provides Lamport/Vector/HLC | SDK client mutations use local revision numbers and SHA-256 fingerprints, not vector clocks |
| Observability / Performance / Benchmarks | **Partial** | `client.getDiagnostics()` exposes local counters; CLI runs `runMicrobenchmark` | No automatic OpenTelemetry export or persisted SDK benchmark history |

## 2. Data & Persistence Ownership

| Data Store | Authoritative Owner | Scope Key | Retention / Capacity |
| :--- | :--- | :--- | :--- |
| PostgreSQL `public.*` (`69` tables) | `@synclab/api` + Supabase | `workspace_id`, `project_id`, `device_id` | Server migrations (`38` migration files in repo) |
| Local SQLite (`records`, `local_outbox`, `local_collections`, conflicts, checkpoints) | `@synclab/sqlite-adapter` (`openReplicaStores`) | `(accountId, workspaceId, projectId, deviceId, isGuest)` | Active outbox capped at `10,000` ops or `16 MiB`; terminal row pruning is operator-owned |
| Browser OPFS (`lab.worker.ts`) | Isolated Web Worker + Web Lock | Laboratory UUIDs `ab1ab000-...` | Subject to browser quota & eviction; **never** shares real workspace scope |
| In-memory testing store | `@synclab/sdk/testing` | Arbitrary test scope | Non-durable; `outbox.size` capped at `10,000` |
| Explorer `evidence.json` | Static build asset | `version: "0.1.0-alpha.1"` | Manually reviewed snapshot; auto-suppresses when version mismatches |

## 3. Notification & Audit Impact Review (`NOTIF-001`–`NOTIF-012`)

Reviewed against `packages/permissions/src/notifications.ts` during this audit:

- **No new authoritative domain event categories** were added by `@synclab/sdk`, `@synclab/react`, `@synclab/cli`, or this report suite.
- SDK local lifecycle transitions, test receipts, console logs, and Realtime wakeup hints **never** generate user notifications (`NOTIF-002`, `NOTIF-008`).
- Existing trusted sync and conflict events remain backend-owned and authorization-checked before delivery (`NOTIF-003`).
- Realtime wakeups act exclusively as coalesced pull triggers and never serve as mutation receipts or audit evidence (`NOTIF-004`).

## 4. Async Mutation Feedback & UI Safety Review

In `/sdk` Explorer ([`apps/web/src/features/sdk/lab.ts`](../../../apps/web/src/features/sdk/lab.ts)):

- Every action (`initialize`, `start`, `pause`, `stop`, `dispose`, `create`, `update`, `remove`, `sync`, `offline`, `online`) executes through the real `@synclab/sdk` client, records timing (`durationMs`), emits structured error codes on failure, and refreshes displayed records/operations from authoritative client state.
- In `@synclab/react`, `useMutation` uses an `inFlightRef` guard preventing duplicate concurrent submissions from rapid clicks (`RCT-012`, `RCT-014`).
