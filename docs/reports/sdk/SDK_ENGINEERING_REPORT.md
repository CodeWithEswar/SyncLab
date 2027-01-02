# SyncLab SDK — Master Engineering Report

- **Package:** `@synclab/sdk` (`0.1.0-alpha.1`, `private: true`, ESM-only, `"sideEffects": false`)
- **Companion Packages:** `@synclab/react@0.1.0-alpha.1`, `@synclab/cli@0.1.0-alpha.1` (at `apps/cli`)
- **Audit Date:** 2027-01-02
- **Git Baseline:** branch `main`, commit `ae203fa2079d9b2894cfc4f630b4f65f74efbfc8` (`328` uncommitted working-tree entries preserved)
- **Toolchain:** Node.js `v24.18.0`, pnpm `12.23.0`, TypeScript `5.9.3`, Vitest `4.1.12`, Zod `4.6.7`, React `19.3.1`
- **Verdict:** **Private integration-ready & demonstration-ready (`12/12` scoped checks). Public production rollout is BLOCKED** — see [SDK_RELEASE_READINESS.md](./SDK_RELEASE_READINESS.md).

> **Honesty notice:** This report separates verified local execution, prior hosted/PostgreSQL verification recorded in [`docs/phases/phase-31-sdk-readiness.md`](../../phases/phase-31-sdk-readiness.md), intentional non-durable demonstrations (`createInMemoryStorageAdapter`, `createMockTransportAdapter`), and unverified production requirements.

## 1. Executive Summary

`@synclab/sdk` is SyncLab's framework-independent, SSR-safe TypeScript client for offline-first synchronization. Rather than creating a second persistence or reconciliation engine, its durable entry points (`@synclab/sdk/sqlite` and `@synclab/sdk/node`) compose the repository's existing `@synclab/core` engines (`LocalMutationEngine`, `PersistentQueueEngine`, `PushSyncEngine`, `PullSyncEngine`, `SnapshotBootstrapEngine`, `CircuitBreaker`, `RealtimeWakeupCoalescer`), `@synclab/algorithms` primitives, `@synclab/protocol` schemas, and `@synclab/sqlite-adapter` stores.

During this final engineering consolidation pass:

- **Zero P0 or P1 defects** were found in `@synclab/sdk`, `@synclab/react`, or `@synclab/cli`.
- **Zero `TODO`, `FIXME`, `HACK`, `XXX`, `as any`, `@ts-ignore`, `@ts-expect-error`, `.skip(`, or `.only(`** matches were found across `packages/sdk/src`, `packages/react/src`, `apps/cli/src`, or `packages/sqlite-adapter/src`.
- **Fresh verification passed (exit `0`)** for builds, strict typechecks, lints, unit/property/recovery tests (`19/19` SDK, `5/5` React, `6/6` CLI, `1/1` web SDK Explorer with `axe-core`), isolated 9-tarball consumer packing & installation (`scripts/verify-sdk-consumer.mjs`), `check:exports`, `check:boundaries`, `check:security`, `check:docs`, reproducible `measure.mjs` microbenchmarks, and live read-only Supabase RLS verification (`69/69` `public` tables with RLS enabled).
- **Documented boundaries remain explicit:** local SQLite encryption is not wired into the SDK, persistent conflict handling is `manual`-only, snapshot recovery is capped at `10,000` rows on a stable boundary, multi-writer Node ownership is unsupported, Windows WebKit 26 lacks OPFS synchronous handles, and the package remains `private: true` (unpublished).

## 2. Package Architecture & Dependency Graph

All packages follow strict unidirectional layering verified by `pnpm check:boundaries` (15 workspace packages, 0 violations) and `pnpm check:exports` (1,014 source files across 12 packages, 0 violations).

```mermaid
flowchart TD
  subgraph Apps["Applications & Developer Surfaces"]
    CLI["@synclab/cli (apps/cli)"]
    WEB["@synclab/web (/sdk Explorer)"]
    API["@synclab/api (Fastify Gateway)"]
  end

  subgraph PublicSDK["Private Prerelease SDK Layer (0.1.0-alpha.1)"]
    REACT["@synclab/react"]
    SDK["@synclab/sdk (5 entry points)"]
  end

  subgraph CoreLayer["Shared Engine & Contracts Layer"]
    SQLITE["@synclab/sqlite-adapter"]
    CORE["@synclab/core"]
    SC["@synclab/storage-contracts"]
    PROTO["@synclab/protocol"]
    PERM["@synclab/permissions"]
    ALGO["@synclab/algorithms"]
  end

  CLI --> SDK
  CLI --> CORE
  WEB --> REACT
  WEB --> SDK
  WEB --> SQLITE
  REACT --> SDK

  SDK --> SQLITE
  SDK --> CORE
  SDK --> PROTO
  SDK --> ALGO

  SQLITE --> CORE
  SQLITE --> SC
  SQLITE --> PROTO
  SQLITE --> ALGO

  CORE --> SC
  CORE --> PROTO
  CORE --> PERM
  CORE --> ALGO
  SC --> PERM

  API --> CORE
  API --> PROTO
  API --> PERM
```

**Key boundary guarantees:**

- Root `@synclab/sdk` imports zero React, Fastify, Supabase, or `node:*` modules (`SDK-028`).
- `@synclab/react` declares `react` (`^19.0.0`) strictly as a `peerDependency` with zero CSS or UI-kit coupling.
- `@synclab/cli` lives under `apps/cli` (not `packages/cli`), exposes `synclab` (`./dist/bin/synclab.js`), and never executes on library import (`CLI-024`).
- `PluginContext` is an API boundary, **not** a JavaScript security sandbox.
- Build script [`packages/sdk/generate.mjs`](../../../packages/sdk/generate.mjs) derives `SDK_PACKAGE` and `signatures` directly from `package.json` and `src/client.ts` to prevent metadata drift.

## 3. Entry Points & Packaging

| Entry Point | Source | Runtime Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `@synclab/sdk` | [`src/index.ts`](../../../packages/sdk/src/index.ts) | Universal ESM, SSR-safe | `createSyncClient`, `defineCollection`, `PluginHost`, lifecycle FSM, 18 errors, registries, contracts |
| `@synclab/sdk/testing` | [`src/testing/index.ts`](../../../packages/sdk/src/testing/index.ts) | Test / Lab only | Non-durable in-memory storage, mock transport, `runStorageAdapterConformanceSuite` |
| `@synclab/sdk/sqlite` | [`src/sqlite.ts`](../../../packages/sdk/src/sqlite.ts) | Trusted SQLite host (Browser Worker / Node) | `createSqliteClient` over `openReplicaStores` and `@synclab/core` engines |
| `@synclab/sdk/node` | [`src/node.ts`](../../../packages/sdk/src/node.ts) | Node.js >= 22 (`node:sqlite`, tested on Node 24) | `createNodeSyncClient` with scoped file-backed SQLite + integrity checks |
| `@synclab/sdk/crdt` | [`src/crdt.ts`](../../../packages/sdk/src/crdt.ts) | Universal ESM | Re-exports 6 versioned CRDT types (`G_COUNTER_V1`, `PN_COUNTER_V1`, `G_SET_V1`, `OR_SET_V1`, `LWW_REGISTER_V1`, `CRDT_MAP_V1`) & factories |

Tarball verification (`scripts/verify-sdk-consumer.mjs`) packs **9 workspace packages** (`algorithms`, `permissions`, `protocol`, `storage-contracts`, `core`, `sqlite-adapter`, `sdk`, `react`, `cli`), confirms zero `workspace:` references in packed manifests, validates all export targets exist inside tarballs, verifies `@synclab/sdk` contains **50 files** with zero `.test.`, `.env`, or `/src/` leaks, installs cleanly into a temp consumer with `--ignore-scripts`, compiles strict `NodeNext` TypeScript examples, SSR-renders React, restarts SQLite, and scaffolds/runs a CLI project.

## 4. Client Lifecycle State Machine

`SDK_LIFECYCLE_TRANSITIONS` defines **13 explicit states** enforced by `canTransitionSdkLifecycle()` in [`packages/sdk/src/contracts.ts`](../../../packages/sdk/src/contracts.ts).

```mermaid
stateDiagram-v2
  [*] --> created
  created --> initializing
  created --> disposing
  initializing --> ready
  initializing --> failed
  initializing --> disposing
  failed --> recovering
  failed --> initializing
  failed --> disposing
  ready --> starting
  ready --> paused
  ready --> stopping
  ready --> recovering
  ready --> degraded
  ready --> disposing
  starting --> running
  starting --> paused
  starting --> failed
  starting --> disposing
  running --> paused
  running --> stopping
  running --> recovering
  running --> degraded
  running --> disposing
  paused --> starting
  paused --> running
  paused --> stopping
  paused --> disposing
  stopping --> stopped
  stopping --> disposing
  stopped --> starting
  stopped --> running
  stopped --> disposing
  recovering --> ready
  recovering --> running
  recovering --> degraded
  recovering --> failed
  recovering --> disposing
  degraded --> starting
  degraded --> recovering
  degraded --> running
  degraded --> paused
  degraded --> stopping
  degraded --> disposing
  disposing --> disposed
  disposed --> [*]
```

**Concurrency & fencing invariants:**

- Concurrent `initialize()` calls share a single in-flight promise.
- Concurrent `dispose()` calls are idempotent and await settled `initPromise`, `activeSyncPromise`, and active `writes` before closing storage permanently.
- `auth.subscribe()` immediately triggers `dispose()` when `accountId` changes or `accessToken` becomes `null`, preventing cross-account response bleed (`TM-229`).
- Same-mode concurrent `sync()`/`push()`/`pull()` calls share the active cycle; conflicting modes or caller-supplied `AbortSignal` reject with `RESOURCE_LIMIT_EXCEEDED`.
- `start()` enables wakeup coalescing via `subscribeWakeups` — **no background polling loop is ever started**.

## 5. Synchronization, Reliability & Data Integrity

SyncLab enforces **at-least-once delivery with transactional idempotency** — never claiming exactly-once network delivery.

1. **Atomic local commit:** `collection.create/update/remove` validates via Zod, enforces canonical payload size (`<= 65,536` bytes in `client.ts`), computes a SHA-256 fingerprint over canonical JSON, and commits record + outbox entry atomically (`applyAtomicMutation`).
2. **Capacity enforcement:** `@synclab/sqlite-adapter/replica.ts` maintains connection-local temp tables/triggers (`replica_capacity`, `replica_version`) synced with `PRAGMA main.data_version` so rollbacks stay exact. Active outbox ceiling is **10,000 operations or 16 MiB**.
3. **Push & ambiguous outcomes:** `createDispatcher` (`dispatch.ts`) wraps HTTP calls in a per-client `CircuitBreaker` (`5` failures / `30s` window -> `30s` open -> `1` half-open probe), honors `Retry-After` up to `5,000 ms`, retries transient HTTP `408/429/500/502/503/504` (only when `init.body` is an immutable string) and `/pull` transport errors. **Lost push responses never blindly replay** — they transition operations to `outcome_unknown` preserving the original `operationId` for receipt reconciliation.
4. **Pull & atomic checkpoints:** `executeAdapterCycle` (`cycle.ts`) and `PullSyncEngine` (`sqlite.ts`) validate response schemas, strictly increasing `BigInt` sequences, page sizes (`<= batchSize`), and cursor progression before activating records and advancing the checkpoint atomically.
5. **Snapshot bootstrap recovery:** On `CURSOR_EXPIRED` or `CHECKPOINT_INVALID`, `SnapshotBootstrapEngine` stages up to `50 × 200 = 10,000` rows. Continuation requires a stable project boundary (HTTP `409` on concurrent write) and activates records + checkpoint atomically while preserving the local outbox and flagging divergent edits for manual resolution.
6. **Defaults & hard limits:**
   - Default `batchSize`: `50` (valid `1..100`)
   - Default `maxPages`: `5` (valid `1..20`)
   - Default `timeoutMs`: `30,000` ms (valid `100..60,000` ms)
   - Default `maxQueryLimit`: `100` (valid `1..500`)
   - `getPendingOperations`: max `500` per page
   - `connection.maxRetries`: default `1` (valid `0..3`)
   - `consistency.createManifest`: max `10,000` records (local revision digest, **not** server convergence certification)

## 6. Security Model & Threat Controls

Controls map directly to [`docs/security/sdk-threat-model.md`](../../security/sdk-threat-model.md) (`TM-229`–`TM-236`):

- **Transport hardening:** `createSqliteClient` permits only `https:` or loopback `http:` (`localhost`/`127.0.0.1`), blocks URL credentials/query/hash, forces `redirect: 'error'`, and performs at most one token refresh after HTTP `401`.
- **Error redaction:** `SdkError` (`schemaVersion: 1`, 18 codes) exposes only `recommendedAction`, UUID-validated `correlationId`, and numeric `issueCount` inside `safeDetails` — never SQL, payloads, tokens, or stack traces.
- **No silent downgrade:** Missing required capabilities (e.g., `durablePersistence`) throw `STORAGE_CAPABILITY_MISSING` instead of falling back to memory (`TM-230`).
- **Database RLS (live read-only check 2027-01-02):** `69/69` tables in `public` have Row-Level Security enabled (`tables_without_rls: null`). See [evidence/supabase-rls-readonly.json](./evidence/supabase-rls-readonly.json).
- **CLI safety:** `apps/cli/src/security.ts` blocks path traversal, null bytes, prototype pollution keys, ANSI/OSC terminal escape injection, and sensitive key leakage (`[REDACTED]`). `sdk-runner.ts` rejects project config overrides of `SYNCLAB_API_URL` and reads tokens strictly from process env.
- **Known security limitation:** Local SQLite files are **not encrypted** by `@synclab/sdk/node` or `@synclab/sdk/sqlite`; hosts must protect directories with OS permissions.

## 7. Companion Documents in This Suite

| Document | Contents |
| :--- | :--- |
| [SDK_ALGORITHMS_REPORT.md](./SDK_ALGORITHMS_REPORT.md) | Algorithms, pseudocode, complexity, bounds, and source paths |
| [SDK_API_REFERENCE.md](./SDK_API_REFERENCE.md) | Verbatim public API signatures, 18 errors, React hooks, CLI commands |
| [SDK_INTEGRATION_REPORT.md](./SDK_INTEGRATION_REPORT.md) | Ecosystem integration matrix, persistence ownership, notifications |
| [SDK_VERIFICATION_REPORT.md](./SDK_VERIFICATION_REPORT.md) | Executed commands, exit codes, test logs, prior vs fresh evidence |
| [SDK_BENCHMARK_REPORT.md](./SDK_BENCHMARK_REPORT.md) | Fresh `measure.mjs` results, baseline comparison, PG timings, caveats |
| [SDK_PENDING_WORK.md](./SDK_PENDING_WORK.md) | Prioritized P0–P3 register, mocks vs real gaps, dispositions |
| [SDK_RELEASE_READINESS.md](./SDK_RELEASE_READINESS.md) | Audit of `12/12` readiness gates and final release verdict |
| [SDK_PRESENTATION_BRIEF.md](./SDK_PRESENTATION_BRIEF.md) | 20-slide, 15–20 minute technical deck outline with speaker notes |
| [SDK_DEMO_SCRIPT.md](./SDK_DEMO_SCRIPT.md) | Step-by-step live demo with clearly labeled local fallback |
| [SDK_TECHNICAL_QA.md](./SDK_TECHNICAL_QA.md) | 42 implementation-accurate technical/viva questions and answers |
