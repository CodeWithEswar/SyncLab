# Application-Wide Engineering Integration Audit & Collections Storage Fix

**Date:** 2026-12-31
**Supabase Project:** `hjsiyzrakjhedsnewjjy` (`eu-west-1`, PostgreSQL 17)

## 1. Root Cause of `Collections unavailable` (HTTP 503)

- **Environment audit (names only, no secrets recorded):**
  - `apps/api/.env`: `SUPABASE_URL=SET`, `SUPABASE_PUBLISHABLE_KEY=SET`, `SUPABASE_SECRET_KEY=EMPTY`, **`DATABASE_URL` absent**.
  - `apps/api/.env.example`: documents `DATABASE_URL` and `DATABASE_SSL` (placeholders only).
  - Root `.env`: `SUPABASE_ACCESS_TOKEN=SET` (CLI/management API only; never exposed to web/API runtime).
- **Code trace:**
  `DataFoundationPage` → `GET /v1/workspaces/:workspaceId/projects/:projectId/collections` → `apps/api/src/modules/collections/routes.ts` → `apps/api/src/app.ts` lines 224–245.
  Because `DATABASE_URL` is absent, `postgresManager` was `null`, so `collectionRepository` was `null`, causing **every collections request to return `503 DATABASE_UNAVAILABLE` (`Direct PostgreSQL storage is not configured.`)**.
  Similarly, `syncPushService` (direct PostgreSQL push/pull/snapshot/checkpoint transaction processor) remains honestly `null` when `DATABASE_URL` is unset.

## 2. Live Supabase Cloud Schema & RLS Findings (`public.collections`)

Read-only + rolled-back authenticated transaction audit verified:

- **RLS policies (all 4 present):**
  - `collections_select_member` (`SELECT`): `workspace_role_of(workspace_id, auth.uid()) IS NOT NULL`
  - `collections_insert_editor_plus` (`INSERT`): `owner` / `admin` / `editor` AND `created_by = auth.uid()`
  - `collections_update_editor_plus` (`UPDATE`): `owner` / `admin` / `editor`
  - `collections_delete_admin_owner` (`DELETE`): `owner` / `admin`
- **Column-level grants for `authenticated`:**
  - `SELECT`: all 13 columns
  - `INSERT`: `conflict_strategy`, `created_by`, `description`, `name`, `project_id`, `schema_definition`, `schema_version`, `slug`, `workspace_id`
  - `UPDATE`: `archived_at`, `conflict_strategy`, `description`, `name`, `schema_definition`, `schema_version`, `updated_at`
  - `DELETE`: table-level grant
- **Triggers & enums:**
  - `trg_collections_protect_timestamps` protects immutable `created_at`.
  - `conflict_strategy` enum: `last_write_wins`, `manual`, `server_wins`, `reject` (exact match to `@synclab/storage-contracts`).
- **End-to-end rolled-back RLS verification:**
  Executed `BEGIN; SET LOCAL ROLE authenticated; ... INSERT -> SELECT -> UPDATE -> DELETE ... ROLLBACK;` against `hjsiyzrakjhedsnewjjy`: **`COLLECTIONS_RLS_LIFECYCLE_VERIFIED`**.
- **Gap noted (not modified without approval):** `public.collections` does not yet have an audit trigger writing to `workspace_audit_events`, and `packages/permissions/src/audit-events.ts` does not yet register `collection.*` events.

## 3. Fixes Implemented

### Backend (`apps/api/`)

- Created [`supabase-collection-repository.ts`](../../apps/api/src/modules/collections/supabase-collection-repository.ts): user-JWT PostgREST implementation of `CollectionRepository` forwarding the caller's verified bearer token on every query (zero `DATABASE_URL` password or `SUPABASE_SECRET_KEY` required; full RLS enforcement).
- Updated [`collections/routes.ts`](../../apps/api/src/modules/collections/routes.ts): added optional `collectionRepositoryFactory?: ((accessToken: string) => CollectionRepository) | null` so `PostgresCollectionRepository`, injected test repositories (`null` or `InMemoryCollectionRepository`), and user-JWT `SupabaseCollectionRepository` all work cleanly without breaking `@synclab/storage-contracts`.
- Updated [`app.ts`](../../apps/api/src/app.ts):
  - Wires `collectionRepositoryFactory` automatically when `DATABASE_URL` is unset and Supabase Auth is configured.
  - Updated `/ready` checks to honestly separate:
    - `auth`: Supabase Auth token verifier
    - `database`: user-scoped Supabase PostgREST profile repository
    - `collections`: `ready` via direct PostgreSQL pool, user-JWT Supabase PostgREST (RLS-enforced), or injected test repo
    - `postgres`: `ready` only when `DATABASE_URL` pool is configured (`not_configured` otherwise, stating push/pull sync routes require `DATABASE_URL`).

### Frontend (`apps/web/`)

- Rebuilt [`DataFoundationPage.tsx`](../../apps/web/src/features/data-foundation/DataFoundationPage.tsx):
  - Removed obsolete `Storage contract layer only` / `Phases 07–13` banner.
  - Added compact search + status filter toolbar (`All statuses`, `Active`, `Archived`) and collection count.
  - Added full lifecycle actions (`Schema`, `Edit details`, `Archive`, `Restore`, `Delete`) using existing `@synclab/ui` dialogs and menus, invalidating both `['collections', ...]` and `['project-summary', ...]` so Project Overview stays synchronized without refresh.
  - Separated error/empty states cleanly: `403` access restricted, `503` unconfigured storage message (without implying retries fix missing server config), recoverable error with working `Try again` retry, and empty `No collections yet` vs `No matching collections`.
- Removed verified obsolete phase notices across production web UI:
  - [`LocalStorageStudioPage.tsx`](../../apps/web/src/features/local-storage/LocalStorageStudioPage.tsx) (`Phases 08–15`)
  - [`PushStudioPage.tsx`](../../apps/web/src/features/sync-studio/PushStudioPage.tsx) (`Phase 12 pull is not implemented` corrected to honest `DATABASE_URL` requirement)
  - [`CausalityStudioPage.tsx`](../../apps/web/src/features/causality/CausalityStudioPage.tsx) (`Phases 17–18`)
  - [`SettingsPage.tsx`](../../apps/web/src/routes/settings/SettingsPage.tsx) (`Phase 04`)
  - [`KeyboardShortcutsDialog.tsx`](../../apps/web/src/components/help/KeyboardShortcutsDialog.tsx) (`Phase 03`)
  - [`HelpPage.tsx`](../../apps/web/src/routes/help/HelpPage.tsx) (`Phase 03`)
  - [`AccountPage.tsx`](../../apps/web/src/features/account/AccountPage.tsx) (`Phase 04`, `Phase 05+`)
  - [`RecoveryStudioPage.tsx`](../../apps/web/src/features/recovery/RecoveryStudioPage.tsx) (`Phase 13`)

_(Historical engineering reports and `QualityStudioPage.tsx`'s Phase 01–38 traceability matrix were intentionally preserved.)_

## 4. Engineering Integration Coverage Matrix

| Module                                                          | Source                                                        | Frontend                         | Backend                                                  | DB / RLS                                        | Runtime Status                                   | Project-Integrated          |
| :-------------------------------------------------------------- | :------------------------------------------------------------ | :------------------------------- | :------------------------------------------------------- | :---------------------------------------------- | :----------------------------------------------- | :-------------------------- |
| Workspaces & Auth                                               | `apps/api/src/modules/workspaces/`                            | Operational                      | Operational                                              | Verified (RLS)                                  | **Ready** (Supabase JWT)                         | Yes                         |
| Project Overview & Summary                                      | `ProjectOverviewPanel.tsx`                                    | Operational                      | Operational                                              | Verified (RLS)                                  | **Ready** (Supabase JWT)                         | Yes                         |
| Data Foundation / Collections                                   | `DataFoundationPage.tsx`, `supabase-collection-repository.ts` | Operational (CRUD/search/filter) | Operational                                              | Verified (`COLLECTIONS_RLS_LIFECYCLE_VERIFIED`) | **Ready** (Supabase JWT; PG optional)            | Yes                         |
| Notifications                                                   | `apps/api/src/modules/notifications/`                         | Operational                      | Operational                                              | Verified (RLS + Realtime)                       | **Ready** (Supabase JWT)                         | Workspace/project-scoped    |
| Push / Pull / Snapshot Sync                                     | `apps/api/src/modules/synchronization/`                       | Sandbox lab + hosted route       | Implemented (`PostgresPushProcessor` / `PullRepository`) | Verified tables/RLS                             | **Requires `DATABASE_URL`** for live server sync | Hosted inside project shell |
| Local Storage (SQLite/OPFS)                                     | `LocalStorageStudioPage.tsx`                                  | Local browser lab                | N/A                                                      | N/A                                             | **Local-only**                                   | Hosted inside project shell |
| Operation Queues                                                | `QueueStudioPage.tsx`                                         | Local sandbox lab                | N/A                                                      | N/A                                             | **Local-only**                                   | Hosted inside project shell |
| Devices / Datasets / Conflicts / Chaos / Convergence / Topology | Respective feature studios                                    | Local simulation UI              | Route modules present (PG/governance)                    | Verified tables/RLS                             | **Project-scoped schema; local UI lab**          | Hosted inside project shell |
| Benchmarks                                                      | `BenchmarksPage.tsx`                                          | Standalone lab UI                | Route module present                                     | Verified table/RLS                              | **Global lab**                                   | Hosted inside project shell |

## 5. Quality Gates

| Gate                           | Command / Check                                                                                           |  Status   | Notes                                                             |
| :----------------------------- | :-------------------------------------------------------------------------------------------------------- | :-------: | :---------------------------------------------------------------- |
| Prettier (`--write`, 14 files) | `pnpm exec prettier --write`                                                                              |  `PASS`   | Clean                                                             |
| API Typecheck                  | `pnpm --filter @synclab/api typecheck`                                                                    |  `PASS`   | Exit 0 (after `UNKNOWN_DATABASE_ERROR`)                           |
| Web Typecheck                  | `pnpm --filter @synclab/web typecheck`                                                                    |  `PASS`   | Exit 0 (after `exactOptionalPropertyTypes` + `JsonPreview` props) |
| API Lint                       | `pnpm --filter @synclab/api lint`                                                                         |  `PASS`   | Exit 0                                                            |
| API Tests                      | `collections.test.ts`, `workspace-governance.test.ts`                                                     |  `PASS`   | 14/14 passed (incl. `/ready` collections vs postgres check)       |
| Web Tests                      | `data-foundation.test.tsx`, `project-overview.test.tsx`, `overview.test.tsx`, `use-api-readiness.test.ts` |  `PASS`   | 14/14 passed (`axe-core`: 0 violations)                           |
| API Build                      | `pnpm --filter @synclab/api build`                                                                        |  `PASS`   | Exit 0                                                            |
| Web Build                      | `pnpm --filter @synclab/web build`                                                                        |  `PASS`   | Built in 48.33s (pre-existing Rollup warnings)                    |
| Live Supabase RLS Check        | Rolled-back `authenticated` INSERT/SELECT/UPDATE/DELETE on `public.collections`                           |  `PASS`   | `COLLECTIONS_RLS_LIFECYCLE_VERIFIED`                              |
| Boundary Check                 | `pnpm check:boundaries`                                                                                   |  `PASS`   | 15 packages, 0 violations                                         |
| Export Check                   | `pnpm check:exports`                                                                                      |  `PASS`   | 680 source files, 12 packages                                     |
| Docs Check                     | `pnpm check:docs`                                                                                         |  `PASS`   | 340 markdown files, 372 internal links, 0 errors                  |
| Live Browser E2E (Playwright)  | Not configured in repo                                                                                    | `BLOCKED` | Covered via RTL + `axe-core` instead                              |

## 6. Cloud Changes / Follow-Ups Requiring Approval

1. **Direct PostgreSQL sync (`DATABASE_URL`):** To enable live server-side `POST /v1/sync/push`, pull, snapshot bootstrap, and checkpoint processing, add the Supabase session/transaction pooler connection string to `apps/api/.env` as `DATABASE_URL` (never commit `.env`).
2. **Collection audit trigger (optional migration):** Register `collection.created` / `collection.updated` / `collection.archived` / `collection.restored` / `collection.deleted` in `packages/permissions/src/audit-events.ts` and add an `AFTER INSERT/UPDATE/DELETE` trigger on `public.collections` so Data Foundation changes appear in Project Overview's Recent Activity timeline.
3. **Wire local studio UIs to `/v1/projects/:projectId/*`:** Connect `DeviceStudioPage`, `ConflictStudioPage`, `ChaosStudioPage`, `DatasetStudioPage`, and `ConvergenceStudioPage` to live backend routes when cloud mode is active.
