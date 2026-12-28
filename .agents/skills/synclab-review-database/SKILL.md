---
name: synclab-review-database
description: >-
  Reviews SyncLab PostgreSQL/Supabase migrations, constraints, RLS policies,
  transactions, indexes, retention policies, and local SQLite outbox/recovery
  design using synclab-engineering database standards.
---

# SyncLab — Database Review Workflow

1. Load [`database.md`](../synclab-engineering/references/database.md), [`synchronization.md`](../synclab-engineering/references/synchronization.md), and [`database-audit.md`](../synclab-engineering/checklists/database-audit.md).
2. Audit PostgreSQL migrations, keys/constraints, RLS isolation, least-privilege roles, transactional idempotency, indexes, pagination, and retention.
3. Audit SQLite per-device isolation, transactional mutations + outbox writes, schema versioning, capability checks, quota handling, and recovery.
4. Report confirmed findings (P0–P4) using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
