# Database Integrity Audit (Live Supabase PostgreSQL)

> Project ref: `hjsiyzrakjhedsnewjjy`
> Method: Read-only metadata & count queries via Supabase Management API (zero secrets printed, zero destructive queries).

## 1. Schema & RLS Coverage

- **Public base tables:** `67`
- **RLS enabled:** `67 / 67` (`100%`)
- **Static security gate (`pnpm check:security`):** `PASS` (`0` errors)
- **Tracked migrations in `supabase_migrations.schema_migrations`:** `17` (including newly applied `20270101000000_project_event_monitoring_and_indexes.sql`)
- **Direct PostgreSQL adapter readiness (`/ready`):** `ready` (`1708ms` pool verification)

### Deny-by-Default Tables (`rls=true`, `policies=0`, Server/Service-Role Only)

Intentional zero-client-access posture verified on:

- `collection_schema_versions`
- `dataset_generation_runs`, `dataset_import_jobs`, `dataset_snapshots`
- `idempotency_keys`
- `inventory_movements`, `inventory_reservations`
- `journal_entries`, `journal_transactions`, `ledger_accounts`
- `project_change_cursors`
- `status_checks`

## 2. Exact Live Row Counts

| Table                                                                                                  | Exact Rows | Notes                                                                                                           |
| :----------------------------------------------------------------------------------------------------- | ---------: | :-------------------------------------------------------------------------------------------------------------- |
| `status_checks`                                                                                        |      `546` | Active Cloudflare monitoring worker writes                                                                      |
| `workspace_audit_events`                                                                               |       `27` | Active governance & device audit history                                                                        |
| `status_daily_rollups`                                                                                 |       `12` | Daily monitoring aggregates                                                                                     |
| `notifications`                                                                                        |        `2` | DB-trigger-generated inbox entries                                                                              |
| `workspace_members`                                                                                    |        `2` | Active workspace membership                                                                                     |
| `workspaces`                                                                                           |        `1` | Test workspace                                                                                                  |
| `projects`                                                                                             |        `1` | Test project                                                                                                    |
| `collections`                                                                                          |        `1` | Initial collection                                                                                              |
| `devices`                                                                                              |        `1` | Registered virtual device                                                                                       |
| `project_settings`                                                                                     |        `0` | **Schema exists (`workspace_id`, `project_id`, `settings`, `schema_version`, `updated_at`), API not yet wired** |
| `records`, `sync_operations`, `operation_receipts`, `change_log`, `sync_checkpoints`, `sync_conflicts` |        `0` | Schema ready; no live push/pull records yet                                                                     |
| `simulation_sessions`, `simulation_runs`                                                               |        `0` | Centralized persistence schema ready                                                                            |

## 3. Verified Live Indexes & Trigger State

- `public.workspace_audit_events_project_created_idx` — **Applied & verified non-null** (`20270101000000`)
- `public.workspace_audit_events_meta_project_idx` — **Applied & verified non-null** (`20270101000000`)
- `private.dispatch_audit_notification()` — Confirmed **all 17 action branches live**, including `project.device_quota_reached`.

## 4. Notable Finding (Open Follow-Up)

`public.project_settings` (`3` RLS policies) and `public.workspace_settings` (`2` RLS policies) already exist in PostgreSQL with `jsonb settings` + `schema_version` columns, yet **zero API endpoints** read or write them. Wiring validated settings CRUD to those existing tables is the single highest-value next backend step (no new tables needed).
