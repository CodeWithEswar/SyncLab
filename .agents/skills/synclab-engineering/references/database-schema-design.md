# Database Schema Design, Tenant-Safe Keys & Data Contracts

## Domain Organization

All application tables live in `public` (or `private` for internal helpers/triggers never exposed via PostgREST). Avoid splitting every domain into a separate PostgreSQL schema unless operational isolation justifies it.

| Domain | Tables |
| :--- | :--- |
| Identity | `profiles`, `user_preferences` |
| Governance | `workspaces`, `workspace_members`, `workspace_invitations`, `workspace_settings` |
| Projects | `projects`, `project_settings` |
| Devices | `devices` |
| Datasets | `collections`, `records`, `record_versions` |
| Synchronization | `sync_operations`, `project_change_cursors`, `change_log`, `sync_checkpoints` |
| Reliability | `idempotency_keys`, `sync_conflicts` |
| Simulation | `failure_scenarios`, `simulation_runs`, `simulation_events` |
| Benchmarks | `benchmark_results` |
| Security / Audit | `security_events`, `workspace_audit_events` |

## Identifier Policy

- Externally addressable entities use UUIDs (`gen_random_uuid()` on server; UUIDv4 client-generated IDs allowed for future offline-created records/operations).
- Never use UUID sort order or client wall-clock timestamps as proof of causal or commit order.
- Synchronization pull order uses strictly monotonic project-scoped `bigint` cursors allocated under lock.

## Tenant-Safe Composite Foreign Keys

Every child of a project MUST enforce composite ownership:

```sql
-- On parent:
UNIQUE (workspace_id, id)

-- On child:
FOREIGN KEY (workspace_id, project_id)
  REFERENCES public.projects (workspace_id, id)
```

Continue the same pattern down the hierarchy:
- `records` references `(workspace_id, project_id, collection_id)` -> `collections`.
- `record_versions` references `(workspace_id, project_id, collection_id, record_id)` -> `records`.

This makes cross-tenant foreign-key references impossible at the database layer (`DB-005`).

## JSONB & Tombstones

- Always keep security-critical columns (`workspace_id`, `project_id`, `revision`, `status`, `schema_version`, `created_by`) in typed relational columns.
- Enforce `jsonb_typeof(...) = 'object'` and `pg_column_size(...) <= <limit>` via `CHECK` constraints (`DB-021`).
- Use tombstones (`deleted_at timestamptz` + incremented `revision` + `change_log` delete entry) so offline replicas observe deletions instead of resurrecting deleted records.
