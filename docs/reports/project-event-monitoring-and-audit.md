# Project Event Monitoring, Audit, Activity & Notification Report

> Status: **Local implementation complete (uncommitted, not pushed to GitHub)**
> Migration: `supabase/migrations/20270101000000_project_event_monitoring_and_indexes.sql` (**applied & verified live on `hjsiyzrakjhedsnewjjy`**)

## 1. Existing Infrastructure Audit (Zero Duplication)

SyncLab already had a production-grade, immutable, RLS-protected event pipeline — this task **reused and connected** it rather than introducing duplicate tables:

| Existing Asset                              | Responsibility                                                                                                                                          | Status                                                                                                        |
| :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------ |
| `public.workspace_audit_events`             | Append-only authoritative audit & activity log (`20261228130000` + `20261231021000_governance_audit_triggers.sql`)                                      | Live in PostgreSQL                                                                                            |
| `public.notifications`                      | Per-recipient in-app inbox with `read_at`, `saved_at`, `done_at`, `unique (recipient_user_id, dedup_key)`, Realtime publication                         | Live in PostgreSQL                                                                                            |
| `public.notification_preferences`           | Per-user category toggles (`permissions` mandatory & non-suppressible)                                                                                  | Live in PostgreSQL                                                                                            |
| `private.dispatch_audit_notification()`     | `AFTER INSERT` DB trigger fanning out authorized notifications from confirmed `success` audit rows                                                      | Live in PostgreSQL (gap fixed in draft migration for `project.device_quota_reached`)                          |
| `packages/permissions/src/audit-events.ts`  | Centralized `AUDIT_EVENT_REGISTRY` (24 typed actions) & `sanitizeAuditMetadata`                                                                         | Extended with safe correlation keys (`projectId`, `deviceId`, `replicaId`, `deviceProfile`, `count`, `limit`) |
| `packages/permissions/src/notifications.ts` | Centralized `NOTIFICATION_EVENT_REGISTRY`, recipient policies, severities, and allowlisted routes                                                       | Reused as single policy authority                                                                             |
| `apps/api/src/modules/notifications/*`      | Authenticated inbox, unread counts, preferences, bulk & action routes                                                                                   | Live & verified                                                                                               |
| `apps/web/src/features/notifications/*`     | Header `NotificationInboxPopover`, `PendingNotificationsDialog` (never auto-opens when unread=0), `NotificationsPage`, `NotificationPreferencesSection` | Live & verified                                                                                               |
| `public.simulation_runs`                    | Isolated persisted simulation storage (`20261231120000_centralized_simulation_persistence.sql`)                                                         | Live & strictly separate from production audit                                                                |

## 2. Verified Gaps Closed in This Task

1. **End-to-end server-side `projectId` audit filtering:**
   - **Discovery:** Both `SupabaseGovernanceRepository.listAuditEventsPage` and `MemoryGovernanceRepository.listAuditEventsPage` **already implemented** `options.projectId`, but `auditEventsQuerySchema` (`apps/api/src/modules/workspaces/schemas.ts`), `routes.ts`, and `useWorkspaceQueries.tsx` did not expose or forward it!
   - **Fix:** Wired `projectId` (strict UUID validation) through API schema, Fastify route, frontend `AuditQueryOptions` + query key, and `AuditActivitySection` inside `ProjectSettingsDialog` (removing the previous client-side 50-row filter).
2. **Safe metadata allowlist (`packages/permissions/src/audit-events.ts`):**
   - Added non-sensitive correlation identifiers (`projectId`, `deviceId`, `replicaId`, `deviceProfile`, `count`, `limit`) to `SAFE_METADATA_KEYS`. Emails, tokens, secrets, headers, and full payloads remain strictly excluded.
3. **Reusable read-only Audit Event Inspector (`AuditEventInspectorDialog.tsx`):**
   - Displays outcome, category, immutable badge, actor, copyable `Event ID` / `Request ID` / `Resource ID`, recorded timestamp, and syntax-highlighted sanitized metadata (`CodeBlock`). Zero edit/delete actions.
4. **Project Settings `Audit & activity` upgrade (`GovernanceSections.tsx`):**
   - Server-filtered immutable events for `project.id`, compact outcome filter (`All`, `Success`, `Denied`, `Failure`), **Inspect latest** dialog trigger, **Full audit log** link, and polished restricted lock card for Editors/Viewers.
5. **Additive migration applied live (`20270101000000_project_event_monitoring_and_indexes.sql`):**
   - Verified `private.dispatch_audit_notification()` on live Supabase already contains all 17 action branches including `project.device_quota_reached` (added in `20261231130000_virtual_registry.sql`), so the migration intentionally left that `SECURITY DEFINER` function untouched.
   - Created and verified both missing composite indexes (`workspace_audit_events_project_created_idx`, `workspace_audit_events_meta_project_idx`), recorded version `20270101000000` in `supabase_migrations.schema_migrations`, and reloaded PostgREST schema cache.

## 3. Honest Module Event Coverage Inventory

| Module                                                                     |      Persisted Audit (`workspace_audit_events`)      |              Notification Routing              | Current Status                                              |
| :------------------------------------------------------------------------- | :--------------------------------------------------: | :--------------------------------------------: | :---------------------------------------------------------- |
| Workspaces (`created/updated/archived/restored`)                           |                   Yes (DB trigger)                   |      Yes (`dispatch_audit_notification`)       | Live & verified                                             |
| Projects (`created/updated/archived/restored/deleted`)                     |                   Yes (DB trigger)                   |      Yes (`dispatch_audit_notification`)       | Live & verified (`projectId` filter now wired end-to-end)   |
| Memberships & ownership                                                    |                Yes (DB trigger / RPC)                |         Yes (mandatory `permissions`)          | Live & verified                                             |
| Invitations (`created/accepted/declined/revoked/reissued`)                 |                      Yes (RPC)                       |       Yes (routine creation suppressed)        | Live & verified                                             |
| Devices (`registered/updated/quota_reached`)                               |            Yes (`devices/routes.ts:311`)             | `quota_reached` routed live (`20261231130000`) | Live & verified (routine `registered`/`updated` kept quiet) |
| Simulations (`chaos`, `convergence`, `topology`, `datasets`, `benchmarks`) |        Isolated (`simulation_runs` / browser)        |    Intentionally suppressed (no inbox spam)    | Isolated; execution timelines remain studio-scoped          |
| Conflicts (`sync_conflicts`, Phase 17/18)                                  |         Read-only live (`not_enabled_live`)          |                 Not yet routed                 | Awaiting live conflict mutation backend enablement          |
| Sync (`push` / `pull` receipts & change log)                               | Protocol tables (`sync_receipts`, `sync_change_log`) |         Not yet routed to global inbox         | Execution tracked in Push Sync studio                       |
| Data Foundation / Queues / Local Storage                                   |         Local SQLite / PG collection tables          |    Intentionally suppressed for routine ops    | Local/studio telemetry only                                 |

## 4. Verification Gates

| Gate                                                                                  |      Status      | Result                                                                                                                 |
| :------------------------------------------------------------------------------------ | :--------------: | :--------------------------------------------------------------------------------------------------------------------- |
| Prettier (`--write`)                                                                  |      `PASS`      | `PRETTIER_EXIT=0`                                                                                                      |
| `@synclab/permissions` build                                                          |      `PASS`      | `PERM_BUILD=0`                                                                                                         |
| `@synclab/api` typecheck                                                              |      `PASS`      | `API_TC=0`                                                                                                             |
| `@synclab/api` tests (`workspace-governance.test.ts` incl. `projectId` + `400` check) |      `PASS`      | `11/11 passed` (`1302ms`)                                                                                              |
| `@synclab/web` typecheck & ESLint (after removing unused `Alert`)                     |      `PASS`      | `WEB_TC=0`, `WEB_ESLINT=0` (0 errors, 0 warnings)                                                                      |
| `@synclab/web` tests (`notifications.test.tsx`, `project-settings.test.tsx`)          |      `PASS`      | `2/2 files, 7/7 tests passed` (`axe-core` 0 violations)                                                                |
| Live Supabase migration apply                                                         |      `PASS`      | `20270101000000` applied & tracked; both indexes verified non-null on `hjsiyzrakjhedsnewjjy`; PostgREST cache reloaded |
| GitHub push                                                                           | `NOT APPLICABLE` | Kept local only per instructions                                                                                       |

## 5. Next Recommended Steps

1. When live Phase 18 conflict resolution mutations and backend benchmark persistence are enabled, register their authoritative events directly through `AUDIT_EVENT_REGISTRY` and `NOTIFICATION_EVENT_REGISTRY`.
