# Realtime Architecture Audit (`RT-01`)

> Inspected live against repository source and Supabase PostgreSQL (`hjsiyzrakjhedsnewjjy`, read-only inspection).

## 1. Existing Realtime Surface (Before This Phase)

| Area                                     | Current Implementation                                                                                                 | Gap Identified                                                                                                                                        |
| :--------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase `supabase_realtime` publication | **Only `public.notifications`** (`20261231040000_notifications_system.sql`)                                            | Workspaces, members, invitations, projects, collections, devices, sync ledger, conflicts, simulations, settings, and audit events were not published. |
| Client Realtime subscriptions            | `useNotificationRealtimeSync` in `apps/web/src/features/notifications/useNotifications.ts` (`notifications:${userId}`) | Single feature only; no shared connection hub, no ref-counted workspace/project scopes, no connection state store.                                    |
| Cross-tab sync                           | `BroadcastChannel('synclab-notifications-sync')`                                                                       | Notifications only; no session/logout signal, no workspace/project/device invalidation, no `originTabId` loop guard.                                  |
| Sync wake-up coalescer                   | `RealtimeWakeupCoalescer` in `packages/core/src/synchronization/pull/realtime-coalescer.ts`                            | Implemented and exported, not yet wired into web realtime hub.                                                                                        |
| Query client & keys                      | Single `QueryClient` in `apps/web/src/app/App.tsx`; ad-hoc inline array keys across 15+ files                          | High risk of key drift across invalidations and subscriptions.                                                                                        |
| Connection state                         | `useApiHealth` + `useBrowserOnline`                                                                                    | No shared Realtime transport state (`connecting`, `connected`, `reconnecting`, `offline`, `degraded`, `unauthorized`).                                |
| Polling                                  | `useNotificationCountsQuery` (`60_000ms`), `topology-monitoring` (`60_000ms`)                                          | Bounded fallback only; no reactive push for workspace/project/studio state.                                                                           |

## 2. Live Supabase RLS Verification (Read-Only)

All candidate tables use `replica_identity = 'default'` and enforce least-privilege `SELECT` RLS for `authenticated`:

- `notifications`: `recipient_user_id = auth.uid()`
- `profiles`: own row, workspace co-members, or notification actors
- `workspaces`, `workspace_members`, `projects`, `collections`, `devices`, `records`, `change_log`, `sync_checkpoints`, `sync_conflicts`, `simulation_sessions`, `simulation_runs`, `project_settings`, `workspace_settings`: `private.workspace_role_of(workspace_id, auth.uid()) IS NOT NULL`
- `workspace_invitations`, `workspace_audit_events`: `owner` / `admin` only
- `operation_receipts`: `owner` / `admin` / `editor` only
- `status_checks`: **excluded** (no direct `authenticated` SELECT policy; remains served via Fastify API).

## 3. Architectural Decisions

1. **Reuse existing stack** — Supabase Realtime + TanStack Query + `BroadcastChannel` + `RealtimeWakeupCoalescer` (`@synclab/core`). No Redis/Kafka added.
2. **Minimal invalidation signals** — Realtime payloads never mutate local SQLite records or mark outbox operations acknowledged.
3. **DEFAULT replica identity** — avoids WAL bloat and avoids broadcasting historical rows.
4. **Migration safety** — `20270101010000_global_realtime_publication.sql` is authored locally and strictly idempotent; it is **not** auto-applied to live Supabase without explicit approval.
