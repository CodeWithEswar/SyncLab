# Authorization & RBAC Standards

- All authorization decisions flow through the centralized deny-by-default contract in `@synclab/permissions` and the API authorization service.
- **Roles:** `owner`, `admin`, `editor`, `viewer`. **Guest** is an isolated local access mode — never a privileged workspace role.
- Never derive privileges from email domains or user-editable `user_metadata` / profile fields.
- **Admins cannot** grant ownership, delete workspaces, or escalate their own role.
- **Resource-based flow:** (1) Verify identity → (2) Resolve authoritative resource → (3) Confirm workspace/owner → (4) Verify membership/permission → (5) Execute mutation → (6) Emit security event.
- Guard against BOLA/IDOR, BFLA, cross-workspace reads, mass assignment of immutable fields, and privilege escalation under concurrent role changes.
