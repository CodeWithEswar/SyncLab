# Identity & Access Management (IAM) Architecture

Permanent IAM standards for SyncLab. Cross-references [security.md](./security.md) and [database.md](./database.md) without duplicating them.

## Core Principles

- **Authentication != Authorization:** Verify *who* the caller is first, then independently evaluate *what* they may perform on the specific resource.
- **Deny by default & least privilege:** Every protected action requires an explicit positive authorization decision.
- **Defense in depth:** Enforce at API middleware **and** PostgreSQL RLS. Client-side route guards and hidden buttons are UX only — never security boundaries.
- **No client-supplied trust:** Never trust client-provided user IDs, roles, ownership, or workspace membership.
- **Auditable privileged actions:** Record denials, failures, and sensitive mutations without logging tokens or credentials.

## Mandatory Activation Criteria

Load these IAM references whenever a task introduces or changes:

- Protected API endpoints or user-specific data
- Workspace resources, roles, or membership checks
- Database tables, views, RPC functions, or RLS policies
- Storage buckets or Realtime subscriptions
- Privileged server-side operations (`SUPABASE_SECRET_KEY` / `service_role`)
- Account management or public guest functionality

## Related IAM Documents

- [authentication.md](./authentication.md)
- [authorization.md](./authorization.md)
- [session-security.md](./session-security.md)
- [supabase-security.md](./supabase-security.md)
- [privacy.md](./privacy.md)
- [security-event-auditing.md](./security-event-auditing.md)
