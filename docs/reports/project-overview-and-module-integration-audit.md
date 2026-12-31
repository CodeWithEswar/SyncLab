# Project Overview Redesign & Engineering Module Integration Audit

**Date:** 2026-12-31
**Scope:** [`apps/web/src/features/projects/`](../../apps/web/src/features/projects/), [`apps/api/src/modules/workspaces/`](../../apps/api/src/modules/workspaces/), live Supabase `public` project-scoped schema audit.

## 1. Root Cause of Stale Statuses

[`ProjectDetailPage.tsx`](../../apps/web/src/features/projects/ProjectDetailPage.tsx) previously rendered a hardcoded `Planned engineering modules` key-value list carried over from early project scaffolding:

- `Virtual Devices` — `Planned (Phase 07+)`
- `Datasets` — `Planned (future phase)`
- `Sync Operations & Outbox` — `Planned (Phase 08–10)`
- `Chaos Experiments & Replays` — `Planned (future phase)`
- `Benchmarks` — `Planned (future phase)`

Scanning `apps/web/src/features/projects/` and `apps/web/src/features/workspaces/` confirmed these 5 entries were the only stale development-phase placeholders in the project management UI. All 5 have been removed from the user-facing Project Overview while preserving historical phase reports under `docs/phases/`.

## 2. Engineering Module & Project Integration Matrix

Audit verified against `apps/web/src/app/router/createAppRouter.tsx` (31 `/w/:workspaceSlug/p/:projectSlug/*` routes), `apps/api/src/modules/*/routes.ts`, and live PostgreSQL metadata on Supabase project `hjsiyzrakjhedsnewjjy`:

| Module / Studio      | Project Route  | UI Uses `projectSlug`? | UI Calls `/v1/` API? | Backend API Module             | Live PG Table(s)                                 | `authenticated` SELECT + RLS | Honest Scope Classification                                 |
| :------------------- | :------------- | :--------------------: | :------------------: | :----------------------------- | :----------------------------------------------- | :--------------------------: | :---------------------------------------------------------- |
| Data foundation      | `/data`        |          Yes           |         Yes          | `datasets` / `synchronization` | `collections`, `records`                         |           Verified           | **Cloud + Local** (project-integrated)                      |
| Push synchronization | `/sync`        |          Yes           |         Yes          | `synchronization` (5+ routes)  | `sync_operations`, `sync_checkpoints`            |           Verified           | **Cloud** (project-integrated)                              |
| Operation inspector  | `/operations`  |           No           |         Yes          | `operations` (4 routes)        | `sync_operations`                                |           Verified           | **Cloud** (route mounted; page lacks `projectSlug` binding) |
| Virtual devices      | `/devices`     |          Yes           |          No          | `devices` (7 routes)           | `devices`                                        |           Verified           | **Project-scoped schema** (UI studio runs local simulation) |
| Datasets             | `/datasets`    |          Yes           |          No          | `datasets` (6 routes)          | `collections`, `records`                         |           Verified           | **Project-scoped schema** (UI studio runs local simulation) |
| Conflict inspector   | `/conflicts`   |          Yes           |          No          | `conflicts` (4 routes)         | `sync_conflicts`                                 |           Verified           | **Project-scoped schema** (UI studio runs local simulation) |
| Chaos & simulations  | `/chaos`       |          Yes           |          No          | `experiments` (3 routes)       | `failure_scenarios`, `simulation_runs`           |           Verified           | **Project-scoped schema** (UI studio runs local simulation) |
| Consistency & CRDTs  | `/convergence` |          Yes           |          No          | `consistency` (6 routes)       | `consistency_runs`, `crdt_states`                |           Verified           | **Project-scoped schema** (UI studio runs local simulation) |
| Topology & network   | `/playground`  |          Yes           |          No          | `topology` (2), `network` (4)  | `topology_layouts`, `network_condition_policies` |           Verified           | **Project-scoped schema** (UI studio runs local simulation) |
| Benchmarks           | `/benchmarks`  |           No           |          No          | `benchmarks` (5 routes)        | `benchmark_results`                              |           Verified           | **Global lab** (schema exists; UI runs standalone)          |
| Local storage        | `/storage`     |          Yes           |          No          | None (browser-local)           | None                                             |             N/A              | **Local lab** (isolated browser SQLite / OPFS)              |
| Operation queues     | `/queues`      |          Yes           |          No          | None (browser-local)           | None                                             |             N/A              | **Local lab** (isolated browser outbox/inbox)               |

> **Honesty note:** No guest-local or browser-local studio state is merged into cloud project metrics. All cloud counts displayed in Project Overview come exclusively from server-side RLS-scoped PostgreSQL queries.

## 3. Live Supabase RLS & Enum Verification

Verified on `hjsiyzrakjhedsnewjjy` (`eu-west-1`, PostgreSQL 17):

- **14 tables verified with `authenticated:SELECT` grants and workspace-member RLS policies:**
  `benchmark_results`, `collections`, `consistency_runs`, `crdt_states`, `devices`, `failure_scenarios`, `network_condition_policies`, `records`, `simulation_runs`, `sync_checkpoints`, `sync_conflicts`, `sync_operations`, `topology_layouts`, `workspace_audit_events` (restricted to `owner` and `admin` roles only).
- **Verified enum values used by summary queries:**
  - `operation_status`: `pending`, `applied`, `conflicted`, `rejected`
  - `conflict_status`: `open`, `resolved`, `dismissed`
  - `device_status`: `active`, `paused`, `decommissioned`
  - `simulation_run_status`: `queued`, `running`, `completed`, `failed`, `cancelled`
- **Zero `SUPABASE_SECRET_KEY` dependency:** All summary counts and audit reads forward the caller's verified bearer JWT via `createUserSupabaseClient(this.config, token)`.

## 4. Implemented Changes

### Backend API (`apps/api/src/modules/workspaces/`)

- Added `ProjectSummaryRecord`, `ProjectSyncSummary`, `ProjectResourcesSummary`, and `AuditEventQueryOptions.projectId` in [`types.ts`](../../apps/api/src/modules/workspaces/types.ts).
- Implemented `getProjectSummary` using parallel user-JWT `head: true, count: 'exact'` queries and project-filtered `workspace_audit_events` (UUID-validated before PostgREST `.or()` filter) in [`supabase-governance-repository.ts`](../../apps/api/src/modules/workspaces/supabase-governance-repository.ts). Failures return `null` per metric rather than fabricating `0`.
- Added matching `getProjectSummary` and `projectId` audit filtering in [`memory-governance-repository.ts`](../../apps/api/src/modules/workspaces/memory-governance-repository.ts).
- Registered `GET /v1/workspaces/:workspaceId/projects/:projectId/summary` in [`routes.ts`](../../apps/api/src/modules/workspaces/routes.ts), enforcing `project:read`, workspace/project ownership isolation (404 across workspaces), and server-side `audit:read` gating.

### Frontend (`apps/web/src/features/`)

- Added `ProjectSummaryDto` (`workspace-api.ts`) and `useProjectSummaryQuery` (`useWorkspaceQueries.tsx`).
- Refined [`ProjectDetailsShell.tsx`](../../apps/web/src/features/projects/ProjectDetailsShell.tsx): compact single-row header with `ProjectAvatar`, status badge, workspace slug path, icon-only `All projects` button on narrow mobile, active tab auto-scroll, and no placeholder descriptions.
- Replaced the obsolete overview cards in [`ProjectDetailPage.tsx`](../../apps/web/src/features/projects/ProjectDetailPage.tsx) with [`ProjectOverviewPanel.tsx`](../../apps/web/src/features/projects/ProjectOverviewPanel.tsx):
  - **4 compact metric cards** (`Collections`, `Sync operations`, `Open conflicts`, `Devices`) showing `—` on loading/error/unavailable.
  - **Conditional `Attention required` alert** rendered only when open conflicts, conflicted/rejected operations, or failed simulation runs exist.
  - **Synchronization overview** panel showing real cloud `sync_operations` breakdown, `sync_checkpoints` count, latest sync `Timestamp`, and honest browser-local queue isolation note.
  - **Engineering resources** directory linking to actual project routes with live counts and honest scope badges (`Cloud + Local`, `Project-scoped`, `Global lab`, `Local lab`).
  - **Recent activity** panel reusing `WorkspaceActivityTimeline` (up to 6 project-filtered events, honest loading/restricted/unavailable/empty states, `View all` gated by `audit:read`).
  - **Project details** compact 2-column grid with `SyncedWorkspaceAvatar` workspace link, slug, status, role, timestamps, and truncated JetBrains Mono UUIDs with copy buttons copying the full UUID.

### Documentation Impact (`APP-DOC-SYNC`)

No public documentation pages referenced `"Planned engineering modules"` or the obsolete `ProjectDetailPage` overview labels. No MDX page edits were required. This report records the authoritative audit matrix.

## 5. Quality Gates

| Gate             | Command / Check                                                                                                          |  Status   | Notes                                                                                                        |
| :--------------- | :----------------------------------------------------------------------------------------------------------------------- | :-------: | :----------------------------------------------------------------------------------------------------------- |
| Formatting       | `pnpm exec prettier --write` (11 modified files)                                                                         |  `PASS`   | Zero formatting diffs remaining                                                                              |
| API Typecheck    | `pnpm --filter @synclab/api typecheck`                                                                                   |  `PASS`   | Exit 0                                                                                                       |
| Web Typecheck    | `pnpm --filter @synclab/web typecheck`                                                                                   |  `PASS`   | Exit 0 (after narrowing `bucket.value`)                                                                      |
| API Lint         | `pnpm --filter @synclab/api lint`                                                                                        |  `PASS`   | Exit 0                                                                                                       |
| Web Lint         | `pnpm --filter @synclab/web lint`                                                                                        |  `FAIL`   | 0 errors in modified files; 1 pre-existing error in unrelated `src/__tests__/auth-experience.test.tsx:26:35` |
| API Tests        | `pnpm --filter @synclab/api test -- --run src/__tests__/workspace-governance.test.ts`                                    |  `PASS`   | 11/11 passed (incl. project summary isolation & `audit:read` gating)                                         |
| Web Tests        | `pnpm --filter @synclab/web test -- --run src/__tests__/project-overview.test.tsx src/__tests__/project-avatar.test.tsx` |  `PASS`   | 7/7 passed (incl. `axe-core` 0 violations)                                                                   |
| API Build        | `pnpm --filter @synclab/api build`                                                                                       |  `PASS`   | Exit 0                                                                                                       |
| Web Build        | `pnpm --filter @synclab/web build`                                                                                       |  `PASS`   | Built in 38.85s (pre-existing Rollup circular-reexport & chunk-size warnings)                                |
| Boundary Check   | `pnpm check:boundaries`                                                                                                  |  `PASS`   | 15 packages, 0 violations                                                                                    |
| Export Check     | `pnpm check:exports`                                                                                                     |  `PASS`   | 677 source files, 12 packages                                                                                |
| Docs Check       | `pnpm check:docs`                                                                                                        |  `PASS`   | 340 markdown files, 372 internal links, 0 errors                                                             |
| Live Browser E2E | Playwright visual verification                                                                                           | `BLOCKED` | Playwright is not configured in this repository                                                              |

## 6. Recommended Follow-Ups (Out of Scope)

1. Connect `DeviceStudioPage`, `ConflictStudioPage`, `ChaosStudioPage`, `DatasetStudioPage`, `ConvergenceStudioPage`, and `OperationStudioPage` directly to their existing `/v1/projects/:projectId/*` endpoints when project-backed cloud mode is enabled.
2. Fix the pre-existing unrelated `@typescript-eslint/consistent-type-imports` error in `apps/web/src/__tests__/auth-experience.test.tsx:26:35`.
3. Resolve the pre-existing Rollup circular-reexport warning on `packages/permissions/dist/permission-registry.js` vs `index.js`.
