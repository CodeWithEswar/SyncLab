# Database Integrity, Migration & Security Audit Checklist

Execute whenever adding/modifying migrations, tables, indexes, RLS policies, repositories, or transactions.

## Schema & Constraints
- [ ] Single authoritative SQL migration under `supabase/migrations/` (no edited shared history).
- [ ] Every tenant-owned table has `workspace_id`; project-owned tables use composite FK `(workspace_id, project_id)`.
- [ ] Child tables enforce full hierarchy composite FKs (e.g., `(workspace_id, project_id, collection_id)`).
- [ ] `CHECK` constraints enforce names, slugs, enums, non-negative revisions/sequences, and JSONB object/size caps.
- [ ] `updated_at` and immutable columns protected via trigger or restricted grants.

## Security & RLS
- [ ] `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` on every exposed table.
- [ ] `REVOKE ALL FROM public, anon, authenticated` precedes minimal explicit grants.
- [ ] Internal tables (`project_change_cursors`, `idempotency_keys`) have zero direct client grants/policies.
- [ ] `change_log`, `record_versions`, `sync_operations`, `sync_conflicts`, `sync_checkpoints` are read-only for clients.
- [ ] All policies use `TO authenticated` + `(select auth.uid())` (never `auth.role()` or `user_metadata`).
- [ ] Helper `SECURITY DEFINER` functions live in `private`, set `search_path = ''`, and revoke `EXECUTE`.
- [ ] No `DATABASE_URL` or privileged credentials reachable from `apps/web` or `@synclab/ui`.

## Transactions, Indexing & Performance
- [ ] Related mutations execute atomically in a single DB transaction or locked RPC.
- [ ] `change_log.sequence` allocated via locked `private.next_project_change_sequence()` (never raw `nextval`).
- [ ] Queries use explicit column selection, parameterization, and bounded `LIMIT`s.
- [ ] No redundant indexes duplicating PK/unique constraints; partial indexes used for active/open slices.
- [ ] Retry logic restricted strictly to `40001` / `40P01` with bounded jitter.

## Retention, Testing & Honesty
- [ ] Tombstone & idempotency retention documented (no silent history deletion).
- [ ] Integrity, RLS, and concurrency SQL tests exist and are marked honestly (`PASS` vs `BLOCKED`).
- [ ] No fabricated capacity, latency, PITR, or benchmark metrics.
