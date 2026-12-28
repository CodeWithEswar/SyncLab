---
name: synclab-review-tenant-isolation
description: >-
  Audits SyncLab multi-tenant boundaries, RBAC policies, ownership invariants,
  invitation token handling, cache isolation, and RLS policies using P0–P4 ratings.
---

# SyncLab — Tenant Isolation Review Workflow

1. Load [`multi-tenancy.md`](../synclab-engineering/references/multi-tenancy.md), [`tenant-isolation.md`](../synclab-engineering/references/tenant-isolation.md), and [`tenant-isolation-audit.md`](../synclab-engineering/checklists/tenant-isolation-audit.md).
2. Inspect SQL policies, transactional functions, Fastify route handlers, `@synclab/permissions`, and frontend query cache keys.
3. Verify negative cross-tenant tests exist and pass. Report findings P0–P4 via [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
