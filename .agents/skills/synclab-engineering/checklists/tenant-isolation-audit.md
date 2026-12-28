# Multi-Tenancy, Permission, Lifecycle & Invitation Audit Checklist

## Tenant Isolation
- [ ] Every tenant table carries authoritative `workspace_id` with FK + indexes.
- [ ] RLS enabled with non-recursive membership helpers (`private` schema, `SET search_path = ''`).
- [ ] Cross-tenant API and DB tests verify Workspace A cannot access Workspace B.
- [ ] Workspace switching clears/scopes query caches and cancels obsolete requests.

## Roles, Ownership & Invitations
- [ ] Exactly one active `owner` enforced via partial unique index + transactional transfer.
- [ ] Admin blocked from inviting/managing owners or other admins; self-promotion blocked.
- [ ] Invitation tokens use 256-bit CSPRNG, store hash only, expire (72h), single-use, email-bound.
- [ ] Archived workspaces block mutations; personal workspaces block invites/transfer/owner leave.
- [ ] No raw invitation tokens or private emails leaked in member directory, logs, or audit events.
- [ ] Destructive actions require confirmation, run transactionally, and emit audit events.
