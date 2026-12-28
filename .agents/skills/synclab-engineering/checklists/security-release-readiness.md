# Security Release Readiness Audit Checklist

Use before any public release or major milestone transition.

## Mandatory Gates

- [ ] Every `public` table in SQL migrations enables Row Level Security (`SEC-005`).
- [ ] Every `SECURITY DEFINER` function pins `search_path` (`SEC-002`).
- [ ] Zero executable dangerous sinks (`eval`, `new Function`, `dangerouslySetInnerHTML`, `shell: true`) (`SEC-011`).
- [ ] Zero leaked secrets across source, docs, and `apps/web/dist` (`SEC-007`, `SEC-008`).
- [ ] `pnpm audit --prod` reports zero unresolved critical/high vulnerabilities.
- [ ] Live RLS & tenant isolation tests executed against target PostgreSQL (`BLOCKED` blocks production release).
- [ ] `SECURITY.md` contains a verified private disclosure channel before public launch.
- [ ] Unknown gates NEVER count as passing (`SEC-028`, `SEC-030`).
