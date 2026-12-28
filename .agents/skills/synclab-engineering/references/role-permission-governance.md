# Role & Permission Governance Rules (AUTHZ-001 – AUTHZ-020)

Fixed roles: `owner`, `admin`, `editor`, `viewer`. Guest is an isolated local access mode, not a workspace role.

- **AUTHZ-001:** Deny by default.
- **AUTHZ-002:** Authentication is not authorization.
- **AUTHZ-003:** Resolve roles solely from authoritative server-side membership.
- **AUTHZ-004:** Evaluate permissions with full resource context.
- **AUTHZ-005:** Role permissions alone are insufficient for member management.
- **AUTHZ-006:** Evaluate both actor and target membership roles.
- **AUTHZ-007:** No user may promote themselves.
- **AUTHZ-008:** Admins cannot manage owners or other admins, nor invite admins.
- **AUTHZ-009:** Ownership transfer requires a dedicated atomic transaction.
- **AUTHZ-010:** Frontend permission checks are presentation only.
- **AUTHZ-011:** Database RLS must protect direct client access.
- **AUTHZ-012:** Every privileged operation must be auditable.
- **AUTHZ-013:** Revoked membership must immediately block subsequent protected operations.
- **AUTHZ-014:** Stale client permission caches must never grant server access.
- **AUTHZ-015:** Unknown roles, permissions, or resource states fail closed.
- **AUTHZ-016:** Policies must enforce archived and deleted resource restrictions.
- **AUTHZ-017:** Policy changes require regression tests.
- **AUTHZ-018:** Never trust user-editable JWT metadata as workspace authorization.
- **AUTHZ-019:** Reuse central `@synclab/permissions` policies instead of ad-hoc endpoint checks.
- **AUTHZ-020:** Authorization failures must not unnecessarily disclose private resource existence.
