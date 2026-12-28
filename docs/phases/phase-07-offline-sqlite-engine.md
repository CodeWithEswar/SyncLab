# Phase 07 Report — Offline-First SQLite Engine, WebAssembly, OPFS, Worker Architecture & Crash-Safe Local Persistence

- **Status:** Complete (Local Implementation, Real Node File-Backed SQLite Verification & Studio UI) — Browser OPFS Multi-Tab & Reload E2E `BLOCKED` pending Playwright installation
- **Date:** 2026-12-28
- **Branch:** `feat/phase-02-design-system` (uncommitted; Phases 02–07 remain local awaiting explicit commit/push authorization)
- **Governance:** `AGENTS.md` + `synclab-engineering` (`OFF-001`–`OFF-025`)

## 1. Executive Summary

Phase 07 establishes SyncLab's offline-first local SQLite storage foundation without prematurely implementing Phases 08–15 (sync wire protocol, outbox/inbox processing, push/pull, conflict resolution, CRDTs).

Key architectural choices validated against the live environment:

1. **Browser SQLite WASM (`@sqlite.org/sqlite-wasm@3.55.0-build1`)** preferring the **`opfs-sahpool`** VFS inside a dedicated Web Worker (`ADR-0026`). `opfs-sahpool` provides durable OPFS persistence **without** forcing global `COOP: same-origin` / `COEP: require-corp` headers, preserving Phase 04 Google OAuth compatibility.
2. **Node.js built-in `node:sqlite` (`DatabaseSync`, Node `v24.18.0`)** in `@synclab/sqlite-adapter/node` — delivers real file-backed WAL durability (`PRAGMA synchronous = FULL`, `PRAGMA foreign_keys = ON`) with zero native C++ addon compilation or supply-chain build-script risk.
3. **Strict scope isolation & uncertain-outcome discipline:** Partitioned by `(accountId, workspaceId, projectId, deviceId, isGuest)`, path-traversal-proof hashed IDs, Web Locks API single-writer coordination, bounded worker queue backpressure, and `OPERATION_OUTCOME_UNKNOWN` classification for mutating timeouts.

## 2. Implemented Scope

- **Engineering governance (`OFF-001`–`OFF-025`):** Added `offline-first-architecture.md`, `sqlite-engineering.md`, `worker-architecture.md`, `storage-recovery.md`, `offline-persistence-audit.md`, and updated `SKILL.md` (`CHECKED=73 BROKEN=0`).
- **`@synclab/storage-contracts`:**
  - Extracted shared constants/schemas into `src/shared.ts` (eliminating circular runtime init).
  - Added `src/local.ts`: `PersistenceMode`, `DatabaseLifecycleState`, `LocalDatabaseScope`, `deriveDatabaseId()`, 18 typed `LocalStorageErrorCode` values with explicit `disposition`, `BrowserStorageCapabilities`, `StorageQuotaInfo`, `LocalResourceLimits`, `LocalSchemaInfo`, `IntegrityCheckResult`, and Zod-validated versioned worker protocol (`WORKER_PROTOCOL_VERSION = 1`).
- **`@synclab/sqlite-adapter` (3 clean exports):**
  - `.` (browser-safe core): `LOCAL_MIGRATIONS` (v1–v3), `DatabaseLifecycleMachine`, `detectBrowserStorageCapabilities()`, `queryStorageQuota()`, `acquireDatabaseExclusiveLock()`, `BoundedWorkerScheduler`.
  - `./browser`: `initializeBrowserSqlite()` wrapping `@sqlite.org/sqlite-wasm` (`opfs-sahpool` preferred; explicit opt-in `memory` fallback; never silently downgrades durable storage).
  - `./node` (blocked from browser bundles in `scripts/check-boundaries.mjs`): `NodeSqliteAdapter` powered by `node:sqlite` (`DatabaseSync`), safe canonical directory path resolution, atomic `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` transactions, transactional migrations with `SCHEMA_INCOMPATIBLE` protection, immutable `local_metadata` scope check on reopen, `verifyIntegrity('quick' | 'full')`, `inspectSchema()`, and diagnostics.
- **Local Storage Studio UI (`apps/web`):**
  - Added `LocalStorageStudioPage.tsx` at `/storage` (guest/local sandbox) and `/w/:workspaceSlug/p/:projectSlug/storage` (project-scoped, linked from `ProjectDetailPage.tsx`).
  - Reuses `@synclab/ui` Graphite primitives; displays actual runtime capability detection, real origin quota estimates (or `Unavailable`), derived scope ID, non-encryption disclosure, offline authz boundary notice, and read-only migration history (**zero** invented CPU/memory/sync metrics).
  - Added `axe-core` accessibility & isolation test in `apps/web/src/__tests__/local-storage.test.tsx`.

## 3. Architecture Decisions (ADRs)

- [`ADR-0026`](../adr/0026-sqlite-wasm-opfs-sahpool-and-node-sqlite.md) — `opfs-sahpool` VFS (OAuth-safe) + built-in Node 24 `node:sqlite`.
- [`ADR-0027`](../adr/0027-local-database-isolation-and-cross-tab-locking.md) — Scope-partitioned database IDs and Web Locks exclusive writer ownership.
- [`ADR-0028`](../adr/0028-worker-protocol-and-uncertain-outcomes.md) — Versioned Zod worker protocol, bounded scheduling, and `OPERATION_OUTCOME_UNKNOWN`.

## 4. Actual Performance Measurements (Real File-Backed `node:sqlite`)

- **Environment:** `Node v24.18.0`, `win32 x64`, `12th Gen Intel(R) Core(TM) i5-1235U` (12 logical CPUs).
- **Mode:** `node-file` (`PRAGMA journal_mode = WAL`, `PRAGMA synchronous = FULL`, `PRAGMA foreign_keys = ON`).
- **Methodology:** Single pass over temporary OS directory per dataset size; synthetic `{ idx, kind }` payloads; deleted immediately after run.

| Dataset (`n`) | Cold Open + Migrate | 100 Single Inserts | Batched Transaction (`n` rows) | `listRecords(50)` | Close & Reopen | Full `integrity_check` | Result |
| ------------: | ------------------: | -----------------: | -----------------------------: | ----------------: | -------------: | ---------------------: | :----: |
|           100 |            35.15 ms |          177.18 ms |        16.35 ms (10.8× faster) |           1.81 ms |       11.26 ms |                2.23 ms |  `ok`  |
|         1,000 |            25.37 ms |                  — |                      104.62 ms |           0.50 ms |       10.17 ms |                3.12 ms |  `ok`  |
|        10,000 |            23.23 ms |                  — |                      943.42 ms |           0.86 ms |       11.93 ms |               48.40 ms |  `ok`  |

> These are local Node.js test measurements on one machine — **not** universal production capacity guarantees or browser OPFS WASM benchmarks.

## 5. Verification Commands & Actual Results

| Command                                                | Environment          | Result           | Notes                                                                                                                                                              |
| :----------------------------------------------------- | :------------------- | :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                                         | Local                | `PASS`           | `526/526` supply-chain entries passed; 10 workspace projects linked                                                                                                |
| `pnpm format` / `pnpm format:check`                    | Local                | `PASS`           | Exit 0                                                                                                                                                             |
| `pnpm -r build`                                        | Local                | `PASS`           | All 10 workspace projects built cleanly (`apps/web` `813` modules, `16.77s`)                                                                                       |
| `pnpm -r typecheck`                                    | Local                | `PASS`           | Exit 0 across all 10 projects (`exactOptionalPropertyTypes`)                                                                                                       |
| `pnpm -r lint`                                         | Local                | `PASS`           | Exit 0; 0 errors (10 pre-existing `react-refresh/only-export-components` warnings)                                                                                 |
| `pnpm -r test`                                         | Local                | `PASS`           | **107/107 passed:** `config` 3, `database-types` 1, `permissions` 34, `storage-contracts` 6, `postgres-adapter` 7, `sqlite-adapter` 7, `ui` 10, `api` 21, `web` 18 |
| `pnpm check:boundaries`                                | Local                | `PASS`           | `9 workspace packages verified, 0 violations` (`node:sqlite` / `sqlite-adapter/node` blocked from browser)                                                         |
| `apps/web/dist` leak scan                              | Local                | `PASS`           | `DIST_CLEAN: 0 leaks found` (no `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `node:sqlite`, `better-sqlite3`, `postgres-adapter`)                                        |
| Governance markdown link check                         | Local                | `PASS`           | `CHECKED=73 BROKEN=0`                                                                                                                                              |
| Real file-backed `node:sqlite` benchmark               | Local (Win/Node 24)  | `PASS`           | 100 / 1,000 / 10,000 rows persisted, reopened, verified `ok`                                                                                                       |
| Browser OPFS reload, multi-tab lock & worker crash E2E | Browser (Playwright) | `BLOCKED`        | Playwright is not installed in this environment                                                                                                                    |
| Browser SQLite WASM throughput benchmarks              | Browser              | `BLOCKED`        | Requires real browser runtime via Playwright                                                                                                                       |
| Remote GitHub Actions CI                               | Remote               | `NOT APPLICABLE` | Uncommitted local branch; no push authorized                                                                                                                       |

## 6. Security & Audit Findings

| ID      | Severity | Area                          | Finding                                                                                                          | Evidence                 | Disposition                                                                                                                              |
| :------ | :------: | :---------------------------- | :--------------------------------------------------------------------------------------------------------------- | :----------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| F-07-01 |    P1    | `storage-contracts`           | Circular runtime import (`index.ts -> local.ts -> index.ts`) left `STORAGE_LIMITS` undefined in Vitest           | Initial test run         | Fixed (extracted `src/shared.ts`)                                                                                                        |
| F-07-02 |    P1    | `sqlite-adapter/browser`      | `@sqlite.org/sqlite-wasm@3.55` typed `sqlite3InitModule()` with 0 args                                           | `TS2554` build error     | Fixed (`sqlite3InitModule()`)                                                                                                            |
| F-07-03 |    P3    | `node-sqlite-adapter.test.ts` | Non-null assertion `adapter.filePath!` flagged by ESLint                                                         | Initial lint run         | Fixed with explicit null guard                                                                                                           |
| F-07-04 |    P2    | `apps/web/dist` bundle        | Entry chunk `854.70 kB` raw / `251.84 kB` gzip (`> 500 kB` Vite threshold)                                       | `vite build` output      | Deferred (existing static `@supabase/supabase-js` import; `LocalStorageStudioPage` itself is lazy-loaded at `14.01 kB` / `4.97 kB` gzip) |
| F-07-05 |    P1    | Browser OPFS verification     | Real browser OPFS persistence across refresh, multi-tab Web Lock contention, and worker termination not executed | Playwright not installed | Marked `BLOCKED` honestly — Node SQLite tests do not substitute for browser OPFS tests                                                   |
| F-07-06 |    P2    | Browser encryption            | OPFS/IndexedDB storage is not encrypted at rest by SyncLab                                                       | Design decision          | Disclosed explicitly in UI & `offline-first-architecture.md`                                                                             |

## 7. Quality Gate Status

| Gate                                                  | Status                                    | Evidence / Reason                                                                                 |
| :---------------------------------------------------- | :---------------------------------------- | :------------------------------------------------------------------------------------------------ |
| Engineering skill extended (`OFF-001`–`OFF-025`)      | `PASS`                                    | 4 refs, 1 checklist, `CHECKED=73 BROKEN=0`                                                        |
| Local contracts & worker protocol                     | `PASS`                                    | `@synclab/storage-contracts` (6/6 tests)                                                          |
| Node file-backed SQLite persistence & recovery        | `PASS`                                    | Real WAL file open/reopen, rollback, FK checks, newer-version safety (7/7 tests)                  |
| Browser SQLite WASM (`opfs-sahpool`) compile & bundle | `PASS` (build) / `BLOCKED` (runtime E2E)  | Built cleanly with `vite build`; Playwright unavailable for live browser persistence verification |
| Cross-tab Web Locks coordination                      | `PASS` (impl) / `BLOCKED` (multi-tab E2E) | `acquireDatabaseExclusiveLock()` implemented; multi-tab browser run pending Playwright            |
| Account, workspace & guest namespace isolation        | `PASS`                                    | Hashed IDs, `local_metadata` scope guard, guest namespace in Studio UI                            |
| Local Storage Studio UI & accessibility               | `PASS`                                    | Reuses `@synclab/ui`, `axe-core` passes, 0 fake metrics                                           |
| Build, typecheck, lint, boundaries, leak scan         | `PASS`                                    | Exit 0 across all 10 workspace projects, 0 dist leaks                                             |
| Node SQLite performance measurements                  | `PASS`                                    | Measured 100 / 1,000 / 10,000 records on Node 24                                                  |
| Browser OPFS performance measurements                 | `BLOCKED`                                 | Requires real browser runtime                                                                     |
| No unresolved local P0/P1 findings                    | `PASS`                                    | All confirmed local defects resolved                                                              |

## 8. Known Limitations & Unresolved Blockers

- Browser OPFS persistence across refresh, multi-tab lock blocking, and worker-kill recovery require Playwright + Chromium (`BLOCKED`).
- IndexedDB fallback VFS is intentionally **not** claimed as implemented (`opfs-sahpool` is primary; `memory` requires explicit opt-in).
- Offline data stays accessible locally until reconnection revalidates server authorization; no cold-start service-worker app shell is implemented yet.
- Live PostgreSQL verification for Phases 05–06 remains pending external/local PostgreSQL access.

## 9. Deferred Functionality

- IndexedDB-backed SQLite fallback VFS.
- Consistent binary database snapshot export & cross-tab coordinated deletion UI.
- Versioned synchronization protocol, atomic local mutation + outbox writes, push/pull, idempotency engine, retry scheduler, conflict resolution, CRDTs, chaos studio, replay, and benchmarks (Phases 08+).

## 10. Phase 08 Readiness

Phase 07 local storage architecture, contracts, Node file-backed SQLite adapter, browser WASM worker layer, Local Storage Studio UI, ADRs, real Node benchmarks, and 107/107 automated tests are complete. Real browser OPFS E2E tests remain explicitly `BLOCKED` pending Playwright installation. **Phase 08 has not been started.**
