-- SyncLab — Project Event Monitoring Composite Indexes
--
-- Purely additive and idempotent:
--   Adds composite indexes tuned for server-side project-scoped audit queries
--   (`GET /v1/workspaces/:workspaceId/audit-events?projectId=<uuid>`).
--   Note: `project.device_quota_reached` routing in `private.dispatch_audit_notification()`
--   was already applied by `20261231130000_virtual_registry.sql`, so that function is
--   intentionally left untouched here.

create index if not exists workspace_audit_events_project_created_idx
  on public.workspace_audit_events (workspace_id, resource_id, created_at desc, id desc)
  where resource_id is not null;

create index if not exists workspace_audit_events_meta_project_idx
  on public.workspace_audit_events (workspace_id, (metadata->>'projectId'), created_at desc)
  where metadata ? 'projectId';
