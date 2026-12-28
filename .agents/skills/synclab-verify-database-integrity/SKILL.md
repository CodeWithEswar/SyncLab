---
name: synclab-verify-database-integrity
description: Verifies SyncLab PostgreSQL schema constraints, composite foreign keys, RLS policies, grants, transactions, and commit-safe change-log ordering using DB-001..DB-025.
---

# Verify SyncLab Database Integrity

1. Read [database-transactions.md](../synclab-engineering/references/database-transactions.md), [data-integrity.md](../synclab-engineering/references/data-integrity.md), and [database-integrity-audit.md](../synclab-engineering/checklists/database-integrity-audit.md).
2. Verify all SQL migrations are ordered, parameterized, and free of unguarded destructive statements.
3. Run `@synclab/storage-contracts`, `@synclab/postgres-adapter`, and `@synclab/api` unit/transaction tests.
4. When a live test PostgreSQL/Supabase instance is authorized, execute:
   - `supabase/tests/integrity/constraints_and_fks.sql`
   - `supabase/tests/rls/data_foundation_rls.sql`
   - `supabase/tests/concurrency/change_log_ordering.sql` (two-session test)
   - `EXPLAIN (ANALYZE, BUFFERS)` on synthetic bounded workloads (never on production destructive paths).
5. If live PostgreSQL is unavailable, mark DB execution checks `BLOCKED` explicitly — never claim mocked tests prove live PostgreSQL constraints or concurrency.
6. Report findings using P0–P4 severities.
