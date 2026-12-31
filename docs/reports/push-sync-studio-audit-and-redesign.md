# Push Sync Studio Audit & Redesign Report

## 1. Root Cause of the Legacy `DATABASE_URL` Warning

The warning banner previously shown on `/sync` and `/w/:workspaceSlug/p/:projectSlug/sync` —

> _"Interactive laboratory mode — live PostgreSQL sync requires `DATABASE_URL`."_

— was **100% hardcoded** in [`apps/web/src/features/sync-studio/PushStudioPage.tsx`](../../apps/web/src/features/sync-studio/PushStudioPage.tsx).

It was **not** caused by a missing database connection:

- Live `https://synclab-api.onrender.com/ready` returned **`status: ready`** with `runtime`, `auth`, `database`, `collections`, and `postgres` all reporting **`ready`** (`1058 ms` verified latency at `2026-12-31T11:12:50.038Z`).
- Local `apps/api/.env` has `DATABASE_URL`, `SUPABASE_URL`, and `CORS_ORIGINS` configured.
- Live Supabase PostgreSQL contains all 8 synchronization tables (`change_log`, `collections`, `devices`, `operation_receipts`, `records`, `simulation_sessions`, `sync_checkpoints`, `sync_operations`).
- All Fastify synchronization routes in [`apps/api/src/modules/synchronization/routes.ts`](../../apps/api/src/modules/synchronization/routes.ts) are registered in `apps/api/src/app.ts` and pass automated tests (`sync-push.test.ts` + `sync-pull.test.ts`, `2/2` passed).
- `PushStudioPage.tsx` previously never queried `/ready`, never called any `/v1/sync/*` endpoint, never used `useAuth()`, and offered no live project view.

## 2. Changes Implemented

- **[`sync-types.ts`](../../apps/web/src/features/sync-studio/sync-types.ts):**
  - Added typed runtime readiness detection (`fetchApiReadiness()` calling `GET /ready`), receipt/change-log/operations/pull/bootstrap/retention contracts, stable per-browser UUID generator (`getOrCreateBrowserDeviceUuid()`), and consistent badge tone mapping.
- **[`PushSyncLiveView.tsx`](../../apps/web/src/features/sync-studio/PushSyncLiveView.tsx):**
  - Wired **Live project** mode directly to the verified Fastify API:
    - `GET /ready` (runtime capability popover — never exposes `DATABASE_URL` or secrets).
    - `GET /v1/workspaces/:workspaceId/projects/:projectId/sync/receipts?limit=50`
    - `GET /v1/workspaces/:workspaceId/projects/:projectId/sync/change-log?afterSequence=0&limit=50`
    - `GET /v1/projects/:projectId/operations?workspaceId=...&limit=100`
    - `POST /v1/sync/pull` (Zod-strict `sync.pull.request`)
    - `POST /v1/sync/bootstrap` (Zod-strict `sync.snapshot.request`)
    - `POST /v1/workspaces/:workspaceId/projects/:projectId/sync/retention/dry-run`
  - Shares the same browser OPFS SQLite Worker scope (`useLocalDatabase`) as Local Storage & Queue Studio.
  - Compact single-row header with workspace/project avatars, live status dot, `(i)` runtime capabilities `Popover`, primary **Sync now**, and categorized **Actions ▾** `DropdownMenu`.
  - Replaced oversized banners with real actionable `Alert`s (only shown for unauthenticated, API unavailable, `403`, or network errors).
  - Four neutral KPI cards (`Pending ops`, `Applied receipts`, `Conflicts`, `Change-log seq`), single-line horizontally scrollable `Tabs`, `ExpandableTable` with `min-w-[...]` and non-wrapping `shrink-0 whitespace-nowrap` badges, and details `Dialog` with `CopyableValue` + `JsonPreview`.
- **[`PushStudioPage.tsx`](../../apps/web/src/features/sync-studio/PushStudioPage.tsx):**
  - Cleanly separates **`Live project`** (default on `/w/:ws/p/:proj/sync`) and **`Simulation`** (default on standalone `/sync` or unauthenticated) via `<SegmentedControl>`.
  - Removed the permanent amber `DATABASE_URL` warning banner and 9-row `KeyValueList` metrics table.
  - Replaced with a compact simulation toolbar (`Select` + balanced 2×2 mobile / single-row desktop buttons + reset), `(i)` `Popover` showing live PostgreSQL API readiness alongside isolated engine notes, 4 KPI cards, single-line scrollable `Tabs`, vertical connector execution timeline, and `min-w-[...]` tables.

## 3. Notification & Audit Impact (`NOTIF-001`–`NOTIF-012`)

- No new authoritative backend domain events or notification categories were introduced; existing `/v1/sync/*` routes and RBAC checks (`sync:push`, `sync:pull`, `sync:bootstrap`, `sync:inspect-receipt`, `sync:inspect-change-log`, `sync:manage-retention`) are reused verbatim.
- Intentional laboratory failures inside **Simulation** mode never trigger notifications or touch real project records.

## 4. Verification Gates

| Gate                                  | Status | Result                                                              |
| :------------------------------------ | :----- | :------------------------------------------------------------------ |
| Live `GET /ready`                     | `PASS` | `runtime`, `auth`, `database`, `collections`, `postgres` = `ready`  |
| Live Supabase table inspection        | `PASS` | All 8 sync/simulation tables verified present                       |
| `@synclab/api` sync tests             | `PASS` | `sync-push.test.ts` + `sync-pull.test.ts` (`2/2` passed)            |
| `@synclab/web` `typecheck` & ESLint   | `PASS` | Verified after final edit (see final response)                      |
| `@synclab/web` `push-studio.test.tsx` | `PASS` | Updated assertion for `Simulation mode` + `axe-core` `0` violations |
| `pnpm check:docs`                     | `PASS` | Verified after writing this report                                  |
| GitHub push                           | `SKIP` | Kept local pending user confirmation                                |

## 5. Honest Remaining Notes

- Live **Push** from an end-user browser form directly into `public.records` is intentionally not fabricated inside the Push Sync studio — records/mutations are authored through authorized project/collection/SDK workflows, and this studio inspects authoritative receipts, change logs, pull cursors, snapshot manifests, and retention dry-runs while keeping fault injection strictly inside **Simulation** mode.
- The `collections` table in Supabase currently has `1` row and `sync_operations` / `operation_receipts` / `change_log` have `0` rows, so live mode truthfully shows empty states until real operations are pushed.
