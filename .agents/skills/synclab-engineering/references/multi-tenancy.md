# Multi-Tenancy Governance Rules (MT-001 – MT-015)

Permanent tenant-isolation standards for SyncLab. Cross-references [identity-access-management.md](./identity-access-management.md) and [supabase-security.md](./supabase-security.md).

- **MT-001:** Every tenant-owned resource must have an authoritative `workspace_id` association.
- **MT-002:** Project-owned resources must belong to an authorized project and its workspace.
- **MT-003:** Never trust client-supplied workspace membership or role claims.
- **MT-004:** Every protected API operation must verify identity and authorization independently.
- **MT-005:** Database RLS policies must enforce tenant isolation independently of frontend controls.
- **MT-006:** Cross-tenant access must be denied by default.
- **MT-007:** Workspace switching must cancel obsolete requests and never expose previously cached private data.
- **MT-008:** Background jobs must carry verified tenant context.
- **MT-009:** Realtime channels must be scoped strictly to authorized resources.
- **MT-010:** Storage object paths must enforce tenant ownership.
- **MT-011:** Workspace IDs and slugs are not secrets and never grant authorization.
- **MT-012:** Archived or pending-deletion resources must obey explicit read-only / recovery access policies.
- **MT-013:** All privileged and lifecycle mutations must emit audit events.
- **MT-014:** Future local SQLite databases and sync queues must be partitioned by identity and tenant context.
- **MT-015:** Every new tenant-owned resource requires cross-tenant authorization tests.
