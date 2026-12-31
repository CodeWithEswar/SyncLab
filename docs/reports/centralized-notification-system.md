# SyncLab — Centralized Notification Engine, Inbox & Notification Center

**Date:** 2026-12-31  
**Scope:** Production-oriented in-app notification system inspired functionally by GitHub Notifications and styled strictly with SyncLab's existing Graphite/Expo design system (`@synclab/ui`), Hugeicons, Inter/JetBrains Mono, and light/dark/system themes.

## 1. Architecture Summary

```text
Confirmed Domain Mutation (RLS / RPC / Trigger)
  └─> public.workspace_audit_events (immutable audit history — NOTIF-004)
        └─> AFTER INSERT trigger private.dispatch_audit_notification() (SECURITY DEFINER)
              ├─> Centralized Policy Routing (mirrors @synclab/permissions NOTIFICATION_EVENT_REGISTRY)
              ├─> Recipient Resolution & Self-Suppression
              ├─> Preference Check (mandatory security events cannot be muted)
              ├─> Idempotent Persist: public.notifications ON CONFLICT (recipient_user_id, dedup_key) DO NOTHING
              └─> Supabase Realtime (postgres_changes, RLS-filtered by recipient_user_id = auth.uid())
                    ├─> Header NotificationInboxPopover (unread count badge, latest 6)
                    ├─> PendingNotificationsDialog (explicit user trigger only; never auto-opens)
                    └─> /notifications Notification Center (Inbox / Unread / Saved / Done)
```

- **Zero dependency on `SUPABASE_SECRET_KEY`:** All Fastify routes run under the authenticated user's JWT with strict RLS and column-level `UPDATE` grants (`read_at`, `saved_at`, `done_at` only).
- **Governance (`NOTIF-001`–`NOTIF-012`):** Permanently recorded in [`AGENTS.md`](../../AGENTS.md) so every future authoritative domain event undergoes notification impact review.

## 2. Key Files

- **Contracts:** [`packages/permissions/src/notifications.ts`](../../packages/permissions/src/notifications.ts) (exported from [`index.ts`](../../packages/permissions/src/index.ts))
- **Icons:** [`packages/ui/src/icons/index.tsx`](../../packages/ui/src/icons/index.tsx) (`inbox`, `inboxUnread`, `inboxCheck`, `bell`, `bookmark`, `archive`, `mailOpen`)
- **Database Migration (Applied Live):** [`supabase/migrations/20261231040000_notifications_system.sql`](../../supabase/migrations/20261231040000_notifications_system.sql)
- **Fastify API:** [`apps/api/src/modules/notifications/`](../../apps/api/src/modules/notifications/) (`types.ts`, `schemas.ts`, `memory-notifications-repository.ts`, `supabase-notifications-repository.ts`, `routes.ts`), registered in [`apps/api/src/app.ts`](../../apps/api/src/app.ts)
- **Frontend Feature:** [`apps/web/src/features/notifications/`](../../apps/web/src/features/notifications/)
  - `notification-api.ts` — typed API helpers
  - `useNotifications.ts` — centralized TanStack Query hooks, Realtime subscription, `BroadcastChannel` cross-tab sync, visibility/online reconciliation, sign-out cache isolation
  - `NotificationResourceAvatar.tsx` — `ProjectAvatar`, `SyncedWorkspaceAvatar`, `Avatar`, semantic status icons
  - `NotificationEmptyState.tsx` — dotted-grid empty state card for all empty/guest/filter/search states
  - `NotificationInboxPopover.tsx` — header inbox trigger, unread count badge (`99+`), latest 6 popover
  - `PendingNotificationsDialog.tsx` — explicit unread-only review dialog (`NOTIF-011`)
  - `NotificationsPage.tsx` — full-window standalone `/notifications` layout (outside `ApplicationShell`, slim top bar with back-to-Overview, logo, unread count, theme toggle, preferences, and account menu; independently scrollable left rail for Inbox/Unread/Saved/Done, Categories, and Workspaces with `SyncedWorkspaceAvatar`; full-width main pane with search, sort, grouping, bulk actions, cursor pagination, and mobile pills/filter `Sheet`)
  - `NotificationPreferencesSection.tsx` — integrated into existing [`SettingsPage.tsx`](../../apps/web/src/routes/settings/SettingsPage.tsx) (`?tab=notifications`)
- **Shell & Routing:** [`ApplicationShell.tsx`](../../apps/web/src/layouts/application-shell/ApplicationShell.tsx), [`createAppRouter.tsx`](../../apps/web/src/app/router/createAppRouter.tsx), [`routes.ts`](../../apps/web/src/app/registry/routes.ts)

## 3. Notification Event Coverage Matrix

| Event (`workspace_audit_events.action`) | Notify? | Recipient Policy                               | Category      | Severity    | Avatar            | Destination            | Mandatory |
| :-------------------------------------- | :-----: | :--------------------------------------------- | :------------ | :---------- | :---------------- | :--------------------- | :-------: |
| `workspace.created`                     |   No    | Suppressed (initiator sees immediate view)     | `workspace`   | `info`      | —                 | —                      |    No     |
| `workspace.updated`                     |   Yes   | `workspace_admins_except_actor`                | `workspace`   | `info`      | `WorkspaceAvatar` | `/w/:slug`             |    No     |
| `workspace.avatar_updated`              |   No    | Suppressed (routine cosmetic change)           | `workspace`   | `info`      | —                 | —                      |    No     |
| `workspace.archived`                    |   Yes   | `workspace_members_except_actor`               | `workspace`   | `warning`   | `WorkspaceAvatar` | `/w/:slug`             |    No     |
| `workspace.restored`                    |   Yes   | `workspace_members_except_actor`               | `workspace`   | `success`   | `WorkspaceAvatar` | `/w/:slug`             |    No     |
| `ownership.transferred`                 |   Yes   | `affected_user_and_admins_except_actor`        | `permissions` | `critical`  | `WorkspaceAvatar` | `/w/:slug/members`     |  **Yes**  |
| `project.created`                       |   Yes   | `workspace_members_except_actor`               | `project`     | `info`      | `ProjectAvatar`   | `/w/:slug/p/:proj`     |    No     |
| `project.updated`                       |   Yes   | `workspace_admins_except_actor`                | `project`     | `info`      | `ProjectAvatar`   | `/w/:slug/p/:proj`     |    No     |
| `project.archived`                      |   Yes   | `workspace_members_except_actor`               | `project`     | `warning`   | `ProjectAvatar`   | `/w/:slug/p/:proj`     |    No     |
| `project.restored`                      |   Yes   | `workspace_members_except_actor`               | `project`     | `success`   | `ProjectAvatar`   | `/w/:slug/p/:proj`     |    No     |
| `project.deleted`                       |   Yes   | `workspace_admins_except_actor`                | `project`     | `warning`   | `ProjectAvatar`   | `/w/:slug/projects`    |    No     |
| `member.joined`                         |   Yes   | `workspace_admins_except_actor`                | `membership`  | `success`   | `WorkspaceAvatar` | `/w/:slug/members`     |    No     |
| `member.left`                           |   Yes   | `workspace_admins_except_actor`                | `membership`  | `info`      | `WorkspaceAvatar` | `/w/:slug/members`     |    No     |
| `member.removed`                        |   Yes   | `affected_user_and_admins_except_actor`        | `permissions` | `warning`   | `WorkspaceAvatar` | `/workspaces`          |  **Yes**  |
| `member.role_changed`                   |   Yes   | `affected_user_and_admins_except_actor`        | `permissions` | `attention` | `WorkspaceAvatar` | `/w/:slug/members`     |  **Yes**  |
| `invitation.created`                    |   No    | Suppressed (manual URL/QR; no email delivery)  | `invitation`  | `info`      | —                 | —                      |    No     |
| `invitation.reissued`                   |   No    | Suppressed (share dialog shown immediately)    | `invitation`  | `info`      | —                 | —                      |    No     |
| `invitation.accepted`                   |   Yes   | `workspace_admins_except_actor`                | `invitation`  | `success`   | `WorkspaceAvatar` | `/w/:slug/invitations` |    No     |
| `invitation.declined`                   |   Yes   | `workspace_admins_except_actor`                | `invitation`  | `info`      | `WorkspaceAvatar` | `/w/:slug/invitations` |    No     |
| `invitation.revoked`                    |   Yes   | `workspace_admins_except_actor`                | `invitation`  | `warning`   | `WorkspaceAvatar` | `/w/:slug/invitations` |    No     |
| `invitation.expired`                    |   No    | Suppressed (derived live in Invitations table) | `invitation`  | `info`      | —                 | —                      |    No     |

### Explicitly Deferred Future Extension Points (Not Fabricated)

- Email, SMS, and browser push delivery channels (in-app delivery only in this phase).
- Aggregated sync/conflict/network/chaos/benchmark background alert producers (local studios currently run client-side; no fake cloud events generated).
- Notification digest scheduling and retention cleanup jobs.
- Multi-device live Playwright E2E tests (Playwright is not configured in this repository).
