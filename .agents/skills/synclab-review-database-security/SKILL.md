---
name: synclab-review-database-security
description: >-
  Reviews SyncLab Supabase PostgreSQL RLS policies, grants, SECURITY DEFINER
  functions, views, migrations, and privileged secret-key access using
  synclab-engineering IAM and database standards.
---

# SyncLab — Database Security Review Workflow

1. Load [`supabase-security.md`](../synclab-engineering/references/supabase-security.md), [`rls-audit.md`](../synclab-engineering/checklists/rls-audit.md), and [`database-audit.md`](../synclab-engineering/checklists/database-audit.md).
2. Inspect all SQL migrations, policies, triggers, functions, grants, and server-side Supabase client usage.
3. Verify negative RLS tests cover anon, User A, User B, immutable identity fields, and restricted audit tables.
4. Classify findings P0–P4 using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
