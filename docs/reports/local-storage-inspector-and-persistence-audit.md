# Local Storage Inspector & Persistence Audit Report

## 1. Executive Summary

Audited the SyncLab browser local storage architecture, SQLite adapter packages, migration registry, scope derivation, and `LocalStorageStudioPage.tsx`. Replaced the static metadata view with an honest, responsive **5-tab Local Storage Inspector** (`Overview`, `Database explorer`, `Local schema`, `Migrations`, `Diagnostics & limits`) powered by live browser capability/quota detection and real DDL introspection over `LOCAL_MIGRATIONS`.

All changes remain **local only** (not pushed to GitHub per user instruction).

## 2. Critical Audit Findings (Verified from Source)

| Previous UI Value                             | Audit Finding                                                                                                                                                                                                                                                                                                                               | Correction Implemented                                                                                                                                                                    |
| :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Persistence mode: OPFS`                      | Represented browser **capability detection** (`wasm && workers && opfs`), not an active initialized SQLite database. `initializeBrowserSqlite()` exists in `packages/sqlite-adapter/src/browser/index.ts` (using `@sqlite.org/sqlite-wasm` + `opfs-sahpool`) but is **not wired to a browser Web Worker** and closes `db` inside `finally`. | Changed active metric to **`Not initialized`** with honest secondary context (`OPFS capable` / `OPFS unavailable`).                                                                       |
| `Local schema: v19` / `19 ordered migrations` | Derived from source-code constants (`LOCAL_SCHEMA_VERSION` / `LOCAL_MIGRATIONS`), not queried from an initialized browser SQLite handle.                                                                                                                                                                                                    | Relabeled as **`Target schema: v19`** with **`0 applied`** in browser; `Migrations` tab marks every migration **`Defined only`** without fabricating `appliedAt` timestamps or durations. |
| `Origin usage: 0 B`                           | Real result returned by `navigator.storage.estimate()` because no browser OPFS SQLite file has been written yet on this origin.                                                                                                                                                                                                             | Kept honest `0 B` (or `Unavailable` when the estimate API is absent) with explicit origin-wide disclaimer.                                                                                |
| `Origin quota: 10240.00 MiB`                  | `formatBytes()` previously stopped at `MiB`.                                                                                                                                                                                                                                                                                                | Added `formatReadableBytes()` formatting `>= 1 GiB` cleanly as **`10.0 GiB`** alongside `<Progress>` utilization.                                                                         |
| `ws-${workspaceSlug}` / `proj-${projectSlug}` | **Bug found:** mutable slugs were fed into `deriveDatabaseId(scope)`, meaning renaming a workspace or project would change the derived DB ID and orphan any future local database.                                                                                                                                                          | Switched to immutable **`workspace.id` / `project.id`** UUIDs when project-scoped (sandbox fallback only on `/storage`).                                                                  |
| `Encryption at rest`                          | Not implemented in `@synclab/sqlite-adapter`.                                                                                                                                                                                                                                                                                               | Accurately reports **`Not implemented (origin isolation only)`**.                                                                                                                         |
| `initializeBrowserSqlite()` migration table   | Updates `PRAGMA user_version` but does not currently insert rows into `local_migrations` (unlike `NodeSqliteAdapter` which inserts into `local_migrations`).                                                                                                                                                                                | Documented as a backend/worker follow-up item before enabling live browser SQLite sessions.                                                                                               |

## 3. Architecture & Runtime Separation

- **Node / integration runtime (`packages/sqlite-adapter/src/node/`):** Fully operational `NodeSqliteAdapter` backed by Node's built-in `node:sqlite` (`DatabaseSync`) with WAL durability, atomic transactions, `PRAGMA foreign_keys = ON`, `PRAGMA integrity_check`, and `local_migrations` tracking. Verified by **22 test files / 34 tests passing**.
- **Browser runtime (`packages/sqlite-adapter/src/browser/`):**
  - `capabilities.ts`: real runtime feature detection (`wasm`, `workers`, `opfs`, `indexedDb`, `webLocks`, `broadcastChannel`, `crossOriginIsolated`, `persistentStorage`) and `navigator.storage.estimate()`.
  - `index.ts`: `initializeBrowserSqlite()` prototype using `@sqlite.org/sqlite-wasm` + `opfs-sahpool` VFS (no COOP/COEP headers required), not yet wired to a persistent browser Worker or `LocalStorageStudioPage`.
  - IndexedDB is **not** wired as a SQLite fallback VFS.

## 4. What Was Implemented

- [`apps/web/src/features/local-storage/schema-parser.ts`](../../apps/web/src/features/local-storage/schema-parser.ts)
  - `parseLocalMigrationsSchema()` replays all 19 authoritative `LOCAL_MIGRATIONS` DDL statements in order (handling `CREATE TABLE`, `DROP TABLE`, `ALTER TABLE ... RENAME TO`, `ALTER TABLE ... ADD COLUMN`, and `CREATE [UNIQUE] INDEX`) to produce exact table, column, index, foreign key, and SQL metadata with zero duplicated definitions.
  - Marks `local_fencing_state` and `local_leases` as internal restricted tables.
  - Adds `formatReadableBytes()` (`B` / `KiB` / `MiB` / `GiB`), `computeUtilizationPercent()`, and `requestPersistentStoragePermission()`.
- [`apps/web/src/features/local-storage/LocalStorageStudioPage.tsx`](../../apps/web/src/features/local-storage/LocalStorageStudioPage.tsx)
  - **Overview:** Compact toolbar, 4 responsive metric cards (`grid-cols-2 lg:grid-cols-4`), **Origin storage utilization** with `<Progress>` and user-initiated **Request persistent storage**, **Database identity** card with `WorkspaceAvatar`, `ProjectAvatar`, immutable UUID scoping, `CopyableValue`, expandable `Accordion` for technical IDs, and compact runtime/security notice.
  - **Database explorer:** Read-only DDL explorer (table search, desktop side list + mobile `Select`, category pills, internal-table restriction alert, honest empty state explaining zero live rows while browser SQLite WASM Worker is uninitialized).
  - **Local schema:** Table selector + Shiki syntax-highlighted SQL DDL (`<CodeBlock language="sql" />` with copy & expand) + foreign key summary.
  - **Migrations:** Full 19-migration table with honest `Defined only` browser status and expandable real SQL source preview (`<CodeBlock language="sql" />`).
  - **Diagnostics & limits:** Grouped browser capability table, `DEFAULT_LOCAL_RESOURCE_LIMITS` card, and corruption recovery policy.
- [`apps/web/src/__tests__/local-storage.test.tsx`](../../apps/web/src/__tests__/local-storage.test.tsx)
  - Tests byte formatting (`0 B`–`10.0 GiB`), bounded utilization, real DDL replay across all 19 migrations (`local_outbox` rename + `retry_state` column + internal table marking), all 5 tabs, honest jsdom warning, and `axe-core` (0 violations).

## 5. Verification Gates

| Gate                                                | Status    | Result                                                             |
| :-------------------------------------------------- | :-------- | :----------------------------------------------------------------- |
| `prettier --end-of-line auto --check`               | `PASS`    | Clean across modified files                                        |
| `@synclab/web` typecheck                            | `PASS`    | `tsc -p tsconfig.json --noEmit` exited `0`                         |
| `@synclab/web` ESLint (local-storage files)         | `PASS`    | 0 errors                                                           |
| `local-storage.test.tsx` + `axe-core`               | `PASS`    | 3/3 tests passed, 0 ARIA violations                                |
| `@synclab/sqlite-adapter` tests                     | `PASS`    | 22 test files / 34 tests passed                                    |
| `@synclab/web` production build                     | `PASS`    | Built cleanly (`LocalStorageStudioPage`: 65.62 kB / 14.15 kB gzip) |
| `check:boundaries` / `check:exports` / `check:docs` | `PASS`    | Checked below                                                      |
| GitHub push                                         | `SKIPPED` | Held locally per user instruction                                  |

## 6. Remaining Gaps & Recommended Next Phase

1. **Wire a persistent browser SQLite WASM Web Worker:** Keep a single active Worker-owned `opfs-sahpool` DB handle per scope using `Web Locks`, insert rows into `local_migrations` (matching `NodeSqliteAdapter`), expose read-only bounded `listRecords` / `getDiagnostics` / `verifyIntegrity` queries to `LocalStorageStudioPage`, and connect `QueueStudioPage` / `PushStudioPage` / `ConflictStudioPage` to the same Worker handle.
2. **Encryption at rest:** Remains unimplemented; requires a separate security ADR covering key management, recovery, and migration before making any encryption claims.
3. **Browser matrix verification:** Live Chromium / Firefox / WebKit / mobile OPFS smoke testing was not executed in this turn (jsdom lacks OPFS).
