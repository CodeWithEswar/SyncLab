-- SyncLab Development Seed (Synthetic Data Only — NEVER load into production)
--
-- Deliberately no-op until a local test workspace is explicitly requested via authenticated API
-- or local test harness, because `auth.users` rows are managed by Supabase Auth.
--
-- See:
--   - `supabase/tests/integrity/constraints_and_fks.sql` (synthetic rollback fixtures)
--   - `supabase/tests/rls/data_foundation_rls.sql` (two-tenant rollback fixtures)
select 'SyncLab seed is intentionally non-destructive and synthetic-only.' as status;
