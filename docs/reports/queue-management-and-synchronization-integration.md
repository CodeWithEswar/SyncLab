# Queue Management & Synchronization Integration Report

## 1. Executive Summary

Audited the SyncLab **Project → Queues** experience, `@synclab/core` `PersistentQueueEngine`, `@synclab/sqlite-adapter` queue stores, backend Fastify `operations` and `synchronization` routes, and the centralized `notifications` / `audit-events` registries.

Wired **both** real persistence layers into **Live project** mode (`/w/:workspaceSlug/p/:projectSlug/queues`):

1. **Authoritative Cloud PostgreSQL (`public.sync_operations`):** Wired `GET /v1/projects/:projectId/operations` in [`apps/api/src/modules/operations/routes.ts`](../../apps/api/src/modules/operations/routes.ts) to query real tenant-scoped rows and aggregate status counts from `public.sync_operations` (joined with `public.collections` for collection name/slug, raw `payload` omitted from list view). Retains honest `storageStatus: 'not_enabled_live'` only when `DATABASE_URL` is absent.
2. **Real Browser OPFS SQLite Worker (`useLocalDatabase`):** Connected **Live project** mode to the live `opfs-sahpool` SQLite WASM Web Worker (`local_outbox`, `local_inbox`, `local_sync_checkpoints`, `local_operation_receipts`) using immutable `(accountId, workspaceId, projectId, deviceId)` UUID scoping shared with **Local Storage**.
3. **Clear Empty, Error & Unconfigured States:** Added `@synclab/ui` `ContextualEmptyState` / `EmptyState` views for empty cloud operations, empty local OPFS queue tables, filtered zero matches, unauthenticated guest access, `403` restricted access, API errors, and unconfigured `not_enabled_live` runtimes.

All changes remain **local only** (not pushed to GitHub per user instruction).

## 2. Root Cause of the Previous Unenabled State

1. **API listing route returned a hardcoded stub:** `registerOperationRoutes` in `apps/api/src/modules/operations/routes.ts` did not accept `postgresManager` from `apps/api/src/app.ts` and unconditionally returned `{ projectId, operations: [], storageStatus: 'not_enabled_live' }`, even though live Render `/ready` confirmed `postgres` and `database` were both `ready`.
2. **Stale UI notice after OPFS Worker rollout:** `QueueStudioPage.tsx` still displayed _"Browser SQLite WASM Worker persistence is also not yet wired in this UI"_ after `BrowserSqliteSession` + `sqlite.worker.ts` + `useLocalDatabase` were implemented and verified running live.
3. **Centralized Notification & Audit Registries:** [`packages/permissions/src/notifications.ts`](../../packages/permissions/src/notifications.ts) and [`packages/permissions/src/audit-events.ts`](../../packages/permissions/src/audit-events.ts) register `workspace`, `project`, `membership`, `invitation`, and `permissions` events only — queue event types remain unregistered, so per `NOTIF-001`–`NOTIF-012` no dummy queue notifications or audit records are emitted.

## 3. Local SQLite vs. Cloud PostgreSQL Table Mapping

| Responsibility         | Local SQLite (`LOCAL_MIGRATIONS` v19)                | Backend / Cloud Status                                                |
| :--------------------- | :--------------------------------------------------- | :-------------------------------------------------------------------- |
| Outbox operations      | `local_outbox` (live Worker counts)                  | `public.sync_operations` via `GET /v1/projects/:projectId/operations` |
| Incoming changes       | `local_inbox` (live Worker counts)                   | Pulled via `POST /v1/sync/pull` / `POST /v1/sync/snapshot`            |
| Leases & fencing       | `local_leases`, `local_fencing_state`                | Device-local only (internal restricted)                               |
| Transition log         | `local_queue_events`                                 | Operational telemetry (not workspace audit log)                       |
| Receipts & checkpoints | `local_operation_receipts`, `local_sync_checkpoints` | Returned by `POST /v1/sync/push` & checkpoint routes                  |

## 4. What Was Implemented

- **Backend (`apps/api`):**
  - Updated [`apps/api/src/modules/operations/routes.ts`](../../apps/api/src/modules/operations/routes.ts) to accept `postgresManager?: OperationQueryExecutor | null`, verify workspace membership + `operations:read` RBAC + project ownership inside the workspace (`404 PROJECT_NOT_FOUND`), return SQL `GROUP BY status` counts + bounded `LIMIT` rows (`max 100`, optional `?status=` filter), and omit raw `payload` from list responses.
  - Passed `options.operationsDb ?? postgresManager` from [`apps/api/src/app.ts`](../../apps/api/src/app.ts).
  - Added live DB query test coverage to [`apps/api/src/__tests__/operations.test.ts`](../../apps/api/src/__tests__/operations.test.ts) while preserving the `not_enabled_live` test path.
- **Frontend (`apps/web`):**
  - Updated [`QueueStudioPage.tsx`](../../apps/web/src/features/queue-studio/QueueStudioPage.tsx) `liveProjectView` to wire `useLocalDatabase`, show distinct **Cloud** and **Local OPFS** status badges, display real KPI cards (`Cloud pending`, `Cloud applied`, `Conflicted / rejected`, `Local outbox`), render a searchable/filterable cloud operations table + metadata details dialog, render real local OPFS table counts, and show `@synclab/ui` empty states when tables have zero rows.
  - Removed the obsolete _"Browser SQLite WASM Worker persistence is also not yet wired"_ notice.
  - Preserved the isolated **Simulator** mode (`PersistentQueueEngine` + `MemoryQueueStore`) on `/queues` and via **Open simulator**.

## 5. Alert, Notification & Audit Routing Policy (Design Compliance)

No synthetic queue notifications or audit records were fabricated (`NOTIF-008`). Future producer registration must flow through `packages/permissions/src/notifications.ts` and `audit-events.ts`:

- High-frequency scheduler transitions (`claim`, `retry`, `lease_expired`) remain **operational telemetry** (`local_queue_events`).
- Significant administrative/security events (manual retry, dead-letter recovery, revoked auth) map to **audit activity** once backed by authoritative server endpoints.
- Actionable persistent failures (capacity exhaustion, dead letters, sustained failure, revoked auth during sync) map to **notifications** with `(recipient_user_id, dedup_key)`.

## 6. Verification Gates

| Gate                                   | Status    | Result                                                                                               |
| :------------------------------------- | :-------- | :--------------------------------------------------------------------------------------------------- |
| `prettier --end-of-line auto --check`  | `PASS`    | All matched files formatted cleanly                                                                  |
| `@synclab/api` typecheck, lint, test   | `PASS`    | `tsc`, `eslint src` (0 errors), `operations.test.ts` (`2/2` passed: `not_enabled_live` + live DB)    |
| `@synclab/web` typecheck, lint, test   | `PASS`    | `tsc`, `eslint` (`QueueStudioPage.tsx`), `queue-studio.test.tsx` (`2/2` passed, `axe-core` 0 issues) |
| `@synclab/api` & `@synclab/web` builds | `PASS`    | `apps/api` built; `apps/web` built (`QueueStudioPage`: `44.13 kB` / `10.14 kB` gzip)                 |
| `pnpm check:docs`                      | `PASS`    | `340` markdown files, `372` internal links, `0` errors                                               |
| GitHub push                            | `SKIPPED` | Kept local per user instruction                                                                      |

## 7. Remaining Follow-Ups

1. **Deploy API update:** Once the user approves committing/pushing to GitHub, Render will deploy the live `GET /v1/projects/:projectId/operations` PostgreSQL handler (turning the live UI from `Cloud unconfigured` to `Cloud live`).
2. **Dead-letter recovery execution (`POST .../recover`):** Still intentionally returns `503 OPERATION_STORAGE_UNAVAILABLE` until server-side transactional dead-letter replay is implemented.
3. **Notification/audit event registration:** Register queue categories and producers centrally in `packages/permissions/src/notifications.ts` and `audit-events.ts` once live producers emit committed backend events.
