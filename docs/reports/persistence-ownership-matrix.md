# Persistence Ownership Matrix

> Authority: Verified against live Supabase PostgreSQL (`67` public tables) and `@synclab/sqlite-adapter` (`LOCAL_MIGRATIONS`).

| Domain Entity                   | Authoritative Store                                       | Local Persistence / Cache                | API / Repo Status                                |
| :------------------------------ | :-------------------------------------------------------- | :--------------------------------------- | :----------------------------------------------- |
| User profiles                   | `public.profiles` (PG)                                    | Auth session cache                       | Live & active                                    |
| Workspaces                      | `public.workspaces` (PG)                                  | TanStack Query cache                     | Live (`1` row)                                   |
| Memberships & roles             | `public.workspace_members` (PG)                           | TanStack Query cache (non-authoritative) | Live (`2` rows)                                  |
| Projects (identity/desc/status) | `public.projects` (PG)                                    | TanStack Query cache                     | Live (`1` row)                                   |
| Project settings overrides      | `public.project_settings` (PG)                            | Not wired                                | **Schema exists (`0` rows), API disconnected**   |
| Workspace settings overrides    | `public.workspace_settings` (PG)                          | Not wired                                | **Schema exists (`0` rows), API disconnected**   |
| Collections & schemas           | `public.collections`, `collection_schema_versions` (PG)   | Local SQLite schema cache                | Live (`1` collection)                            |
| Replicated records              | `public.records`, `record_versions` (PG)                  | Local SQLite records table               | Live ready (`0` rows)                            |
| Virtual devices                 | `public.devices` (PG)                                     | Runtime manager + localStorage fallback  | Live (`1` row)                                   |
| Sync operations / outbox        | `public.sync_operations` (PG post-push)                   | Durable SQLite outbox                    | Live ready (`0` rows)                            |
| Operation receipts              | `public.operation_receipts` (PG)                          | Local receipt cache                      | Live ready (`0` rows)                            |
| Change log & checkpoints        | `public.change_log`, `sync_checkpoints` (PG)              | Per-replica SQLite checkpoint            | Live ready (`0` rows)                            |
| Authoritative conflicts         | `public.sync_conflicts`, `conflict_resolutions` (PG)      | Local lab state                          | Live read-only (`not_enabled_live` writes)       |
| Simulation sessions & runs      | `public.simulation_sessions`, `simulation_runs` (PG)      | Browser/in-memory lab state              | Schema live (`0` rows)                           |
| Topology layouts                | `public.topology_layouts` (PG)                            | React Flow runtime state                 | Save returns `not_enabled_live`                  |
| Benchmark history               | Browser `localStorage` (`arena-history`, `suite-history`) | `localStorage` (client-reported)         | Remote runner `503 BENCHMARK_RUNNER_UNAVAILABLE` |
| Notifications                   | `public.notifications` (PG)                               | TanStack Query + Realtime                | Live (`2` rows)                                  |
| Notification preferences        | `public.notification_preferences` (PG)                    | TanStack Query cache                     | Live                                             |
| Audit events                    | `public.workspace_audit_events` (PG, immutable)           | None (never authoritative locally)       | Live (`27` rows, indexed by project)             |
| Monitoring samples              | `public.status_checks`, `status_daily_rollups` (PG)       | None                                     | Live (`546` checks, `12` rollups)                |
