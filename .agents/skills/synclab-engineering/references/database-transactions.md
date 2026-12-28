# Database Migrations, Transactions & Concurrency

## Migration Standards

- SQL files under `supabase/migrations/YYYYMMDDHHMMSS_description.sql` are authoritative.
- Never rewrite an already-applied shared migration (`DB-003`).
- Use idempotent guards (`create table if not exists`, `duplicate_object` exception blocks for enums) only where safe during bootstrap; keep incremental migrations deterministic and strictly ordered.
- Breaking changes use expand-and-contract (add nullable/new column -> backfill -> switch reads/writes -> drop old column in a later release).
- Never run `db reset` or destructive migrations against shared or production databases (`DB-020`).
- Down migrations do not replace tested backups and restore runbooks.

## Transaction Architecture

- Multiple sequential Supabase REST/HTTP requests are **not** atomic. Multi-step invariants must run inside one PostgreSQL transaction (`BEGIN`/`COMMIT`/`ROLLBACK`) via `@synclab/postgres-adapter` or a locked `SECURITY DEFINER` RPC.
- Always pass the transaction-scoped executor (`tx`) to participating repositories so queries cannot accidentally escape onto the outer pool.
- Always `ROLLBACK` on error and `release()` the pooled client inside `finally`.
- Set bounded `statement_timeout` via `SET LOCAL statement_timeout = '<ms>ms'` for interactive mutations.

## Isolation & Commit-Safe Change-Log Ordering

- Default to `READ COMMITTED` with explicit row locking (`FOR UPDATE`) in a consistent acquisition order: `workspace -> project -> project_change_cursors -> collection/record`.
- **Critical distributed systems rule:** PostgreSQL `SERIAL`/`SEQUENCE` (`nextval`) does **not** guarantee commit order — a transaction with sequence 10 may commit after sequence 11, permanently causing pull consumers to skip sequence 10.
- SyncLab allocates project-scoped `change_log.sequence` values exclusively via `private.next_project_change_sequence(workspace_id, project_id)` which locks the project cursor row `FOR UPDATE` until `COMMIT`.
- Retry **only** explicit retryable SQLSTATE failures (`40001` serialization failure, `40P01` deadlock) on idempotent transactions with bounded attempts and jitter.
