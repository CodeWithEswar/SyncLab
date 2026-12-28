# Workspace & Project Architecture

- Hierarchy: `User` → `Workspace` (`personal` | `team`) → `Members`, `Invitations`, `WorkspaceSettings`, `WorkspaceAuditEvents`, `Projects` → future engineering resources (`Devices`, `Datasets`, `Operations`, `Conflicts`, `Simulations`, `Benchmarks`).
- **Personal workspace:** One per user, single owner, invitations disabled, ownership transfer disabled, owner cannot leave.
- **Team workspace:** Multiple active members, invitations enabled (72h default), role administration, atomic ownership transfer (former owner becomes `admin`).
- **Lifecycle:** `active` → `archived` (read-only except owner recovery/deletion) → `pending_deletion` (blocks mutations). Never fake scheduled deletion jobs.
- **Slug resolution:** Resolve slugs to authoritative UUIDs server-side; never authorize by slug alone.
