---
name: synclab-add-database-table
description: Guides adding a new tenant-safe PostgreSQL table, migration, RLS policies, grants, indexes, contracts, and tests in SyncLab following DB-001..DB-025.
---

# Add a SyncLab Database Table

1. Read [database-architecture.md](../synclab-engineering/references/database-architecture.md), [database-schema-design.md](../synclab-engineering/references/database-schema-design.md), and [supabase-security.md](../synclab-engineering/references/supabase-security.md).
2. Confirm domain placement and whether the table belongs in `public` (exposed) or `private` (internal only).
3. Author a new timestamped migration in `supabase/migrations/` (never modify already-applied shared migrations).
4. Include:
   - UUID primary key (or natural composite PK where appropriate).
   - Composite tenant-safe foreign keys (`(workspace_id, project_id)` -> `projects`).
   - `CHECK` constraints for string bounds, enums, versions, revisions, and JSONB type/size limits.
   - `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL`, explicit least-privilege grants, and `TO authenticated` policies using `private.workspace_role_of()`.
   - Indexes tied to concrete query patterns (avoid duplicating PK/unique indexes).
5. Update `@synclab/storage-contracts` (Zod validation + DTOs + repository contract) and regenerate `@synclab/database-types`.
6. Add rollback-safe SQL tests in `supabase/tests/integrity/` and `supabase/tests/rls/`.
7. Update retention docs in `docs/database/retention-and-recovery.md` and record verification status honestly (`PASS` / `BLOCKED`).
