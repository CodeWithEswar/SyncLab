---
name: synclab-add-protected-resource
description: >-
  Guides adding a new workspace- or project-owned resource to SyncLab following
  MT-001..MT-015, AUTHZ-001..AUTHZ-020, RLS, auditing, and cross-tenant tests.
---

# SyncLab — Add Protected Resource Workflow

1. Load [`multi-tenancy.md`](../synclab-engineering/references/multi-tenancy.md), [`role-permission-governance.md`](../synclab-engineering/references/role-permission-governance.md), and [`supabase-security.md`](../synclab-engineering/references/supabase-security.md).
2. Add authoritative `workspace_id` (and `project_id` if applicable), FKs, constraints, and access-pattern indexes.
3. Add permissions to `@synclab/permissions` and table-driven tests before wiring endpoints.
4. Enable RLS with explicit `TO authenticated` policies + non-recursive membership checks.
5. Enforce `AuthorizationService` in Fastify handlers and emit audit events on mutations/denials.
6. Add cross-tenant negative tests (API + SQL) and verify with [`tenant-isolation-audit.md`](../synclab-engineering/checklists/tenant-isolation-audit.md).
