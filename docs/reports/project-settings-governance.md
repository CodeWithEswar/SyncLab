# Project Settings & Governance Report

> Status: **Local implementation complete (uncommitted, not pushed to GitHub)**
> Route: `/w/:workspaceSlug/p/:projectSlug/settings` (deep links via `?section=<id>`)

## 1. Scope & Architecture

Refactored Project Settings from three stacked cards in `ProjectDetailPage.tsx` into a modular, centralized configuration and governance workspace under `apps/web/src/features/projects/settings/`:

| File                           | Responsibility                                                                                                                                                                                                          |
| :----------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings-registry.ts`         | Single source of truth for the 12 sections, 4 groups, icons, honest persistence-source badges, `?section=` parser, and `formatByteLimit`.                                                                               |
| `SettingsPrimitives.tsx`       | Reusable `SettingsSectionPanel`, `PolicyList`, `PolicyRow`, `StudioLinkButton`, and `CharCounter`.                                                                                                                      |
| `GeneralAccessSections.tsx`    | `GeneralSettingsSection` (identity strip, `CopyableValue` ID/URL, name w/ live slug check, description, Save/Discard) and `AccessPermissionsSection` (effective role + canonical `PermissionMatrix`).                   |
| `EnginePolicySections.tsx`     | `SynchronizationSettingsSection`, `LocalStorageSettingsSection`, `DevicesSettingsSection`, `QueuesSettingsSection`, and `DataConflictsSettingsSection` driven by real package constants and live device/storage probes. |
| `GovernanceSections.tsx`       | `SimulationSettingsSection`, `BenchmarksSettingsSection` (incl. Clear local history), `NotificationsSettingsSection`, `AuditActivitySection`, and `DangerZoneSection` (Archive/Restore/typed-slug Delete).              |
| `ProjectSettingsWorkspace.tsx` | Desktop grouped left navigation rail (`lg+`), mobile/tablet single-row `Select` switcher (`<lg`), and URL search param deep-link state (`?section=`).                                                                   |

`ProjectDetailPage.tsx` was simplified to delegate `mode="settings"` to `ProjectSettingsWorkspace`.

## 2. Section Inventory & Persistence Honesty

| Section (`?section=`) | Backing Source                                                                                                                       |                 Editable?                  | Notes                                                                                                                                                     |
| :-------------------- | :----------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `general`             | PostgreSQL (`PATCH /v1/workspaces/:wsId/projects/:projId`)                                                                           | Yes (Owner/Admin/Editor on active project) | Name, description, read-only slug w/ live derived-slug check, immutable ID & URL copy, Discard guard.                                                     |
| `access`              | `@synclab/permissions` + Fastify + PG RLS                                                                                            |               Read-only here               | Reuses canonical `PermissionMatrix` (`currentRole={workspace.role}`). Links to Workspace Members.                                                         |
| `sync`                | `@synclab/protocol` (`DEFAULT_PROTOCOL_LIMITS`) + `@synclab/core` (`DEFAULT_ADAPTIVE_BATCH_POLICY`)                                  |             Read-only defaults             | Clearly states per-project PG sync overrides are not yet enabled.                                                                                         |
| `storage`             | Browser runtime (`detectBrowserStorageCapabilities`, `queryStorageQuota`) + `DEFAULT_LOCAL_RESOURCE_LIMITS` + `LOCAL_SCHEMA_VERSION` |            Read-only live probe            | Labels origin quota as browser-origin estimate, not per-project DB size.                                                                                  |
| `devices`             | `useDeviceRegistry()` + `DEFAULT_DEVICE_RESOURCE_POLICY`                                                                             |             Read-only summary              | Shows live registered count / max limit and links to Device Studio.                                                                                       |
| `queues`              | `DEFAULT_QUEUE_CAPACITY_POLICY` (`@synclab/core`)                                                                                    |             Read-only defaults             | Notes per-project PG queue overrides are not yet configurable.                                                                                            |
| `data`                | `DEFAULT_CONSERVATIVE_POLICY` (`@synclab/core`)                                                                                      |             Read-only defaults             | Notes Phase 18 live PG policy editing is `not_enabled_live`.                                                                                              |
| `simulation`          | `DEFAULT_EXPERIMENT_BUDGET` (`@synclab/core`)                                                                                        |             Read-only defaults             | Preserves laboratory isolation notice; links to Chaos & Convergence.                                                                                      |
| `benchmarks`          | `DEFAULT_BENCHMARK_SAFETY_BUDGET` + `DEFAULT_REGRESSION_POLICY` + `localStorage`                                                     |            Clear local history             | Confirmed `AlertDialog` clears `arena-history` and `suite-history` keys; notes remote runner `503 BENCHMARK_RUNNER_UNAVAILABLE`.                          |
| `notifications`       | Reuses `NotificationPreferencesSection`                                                                                              |            Yes (personal prefs)            | Explicitly states these are personal in-app prefs shared across workspaces (no project webhook/email routing).                                            |
| `audit`               | `useAuditEventsPageQuery({ limit: 50, category: 'project' })` + `WorkspaceActivityTimeline`                                          |          Read-only (Owner/Admin)           | Restricted alert for Editors/Viewers. Explicitly notes client-side filtering of latest 50 workspace project events (no `projectId` API filter param yet). |
| `danger`              | PostgreSQL (`POST .../archive`, `POST .../restore`, `DELETE ...`)                                                                    |      Owner/Admin on active workspace       | `AlertDialog` for Archive; `Dialog` requiring exact `project.slug` or `project.name` before enabling permanent Delete.                                    |

## 3. Proposed vs Actual RBAC Matrix Reconciliation

All UI controls strictly mirror `@synclab/permissions` (`ROLE_PERMISSIONS` + `evaluateAuthorization`), with Fastify and PostgreSQL RLS remaining authoritative:

| Action                                        |  Owner  |  Admin  | Editor  | Viewer  |
| :-------------------------------------------- | :-----: | :-----: | :-----: | :-----: |
| `project:read`                                | Allowed | Allowed | Allowed | Allowed |
| `project:update` (active workspace & project) | Allowed | Allowed | Allowed | Denied  |
| `project:archive` / `project:restore`         | Allowed | Allowed | Denied  | Denied  |
| `project:delete`                              | Allowed | Allowed | Denied  | Denied  |
| `audit:read`                                  | Allowed | Allowed | Denied  | Denied  |

> Note: Existing backend `updateProjectSchema` (`apps/api/src/modules/workspaces/schemas.ts`) persists `name` and `description` only. No unapproved database migration was applied to live Supabase. Adding a `public.project_settings` table for per-project sync/queue/device policy overrides and adding a server-side `projectId` query parameter on `GET /v1/workspaces/:workspaceId/audit-events` are recommended future backend steps requiring explicit migration approval.

## 4. Verification Gates

| Gate                                                                                  |      Status      | Result                                                                              |
| :------------------------------------------------------------------------------------ | :--------------: | :---------------------------------------------------------------------------------- |
| Prettier format check (`--write` re-run clean)                                        |      `PASS`      | `PRETTIER_EXIT=0` (all 6 edited/new files unchanged)                                |
| TypeScript (`pnpm --filter @synclab/web typecheck`)                                   |      `PASS`      | `TYPECHECK_EXIT=0`                                                                  |
| ESLint (`ProjectDetailPage.tsx`, `settings/`, `project-settings.test.tsx`)            |      `PASS`      | `ESLINT_EXIT=0` (0 errors, 0 warnings)                                              |
| Docs check (`pnpm check:docs`)                                                        |      `PASS`      | `340 markdown files, 372 internal links, 0 errors`                                  |
| Unit & `axe-core` tests (`project-settings`, `project-overview`, `permission-matrix`) |      `PASS`      | `3/3 files, 10/10 tests passed` (`axe-core` 0 violations)                           |
| Production build (`pnpm --filter @synclab/web build`)                                 |      `PASS`      | `built in 36.00s` (`ProjectDetailPage-ByXUaGHD.js` `54.15 kB \| gzip: 13.71 kB`)    |
| Live Supabase migrations                                                              | `NOT APPLICABLE` | No schema changes applied (awaiting user approval if per-project overrides desired) |
| GitHub push                                                                           | `NOT APPLICABLE` | Kept local only per instructions                                                    |

## 5. Documentation & Notification Impact Review

- **APP-DOC-SYNC:** No existing published MDX docs reference the internal 12-section Project Settings rail yet; this completion report records the new UI architecture and honest backend boundaries.
- **NOTIF-001–012:** No new authoritative backend domain events were introduced. The `Notifications` section strictly reuses the existing `NotificationPreferencesSection` component and API without fabricating dummy notifications or channels.
