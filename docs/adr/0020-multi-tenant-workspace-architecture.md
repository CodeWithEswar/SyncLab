# ADR-0020: Multi-Tenant Workspace Architecture

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 05 — Multi-Tenant Workspaces & Governance

## Context

SyncLab requires strict security isolation between teams and individual engineers before introducing virtual devices, datasets, sync logs, chaos simulations, and benchmarks.

## Decision

Model every engineering resource under an explicit two-level tenant hierarchy:

`Workspace (personal | team) -> Project -> future engineering resources`

Enforce tenant boundaries independently across three layers:

1. **Pure policy contracts (`@synclab/permissions`)**: context-aware, deny-by-default `evaluateAuthorization()`.
2. **API transport (`apps/api`)**: centralized `AuthorizationService`, membership lookup returning `404` for non-members (concealing workspace existence), strict Zod `.strict()` schemas, and transactional repository abstraction.
3. **Database (`supabase/migrations/20261228130000_phase05_workspaces_and_governance.sql`)**: Row Level Security using private `security definer` helper `private.workspace_role_of(uuid)` with `search_path = ''`, least-privilege table grants, and `security_invoker = true` directory views.

Client caches (TanStack Query) are cleared on auth identity change or sign-out via `AuthProvider.onIdentityChange` (MT-007).

## Consequences

- **Positive:** Strong defense in depth; future phases attach resources cleanly to `workspace_id` / `project_id`.
- **Negative:** Every new tenant-owned resource must add RLS policies, API authorization checks, and cross-tenant negative tests.
