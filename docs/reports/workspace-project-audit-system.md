# SyncLab — Workspace & Project Audit Activity System

**Date:** 2026-12-31  
**Output Rule:** Concise execution-first summary. No mock previews or fabricated metrics.

## 1. Architecture & Fixes Delivered

1. **Centralized typed registry ([`audit-events.ts`](../../packages/permissions/src/audit-events.ts)):**
   - Shared between `@synclab/api` and `@synclab/web` via `@synclab/permissions`.
   - Defines all 19 verified DB/RPC/trigger event identifiers (fixed prior mismatches: `ownership.transferred` and `member.role_changed`).
   - Provides `getAuditActionsForCategory()`, `getAuditEventDefinition()` (with safe unknown-event fallback), and `sanitizeAuditMetadata()` (strict allowlist stripping secrets, tokens, emails, cookies, headers, passwords, and nested payloads).
2. **Atomic DB audit triggers (applied live on `hjsiyzrakjhedsnewjjy`):**
   - [`20261231021000_governance_audit_triggers.sql`](../../supabase/migrations/20261231021000_governance_audit_triggers.sql): `private.record_project_audit()` and `private.record_workspace_audit()` (`SECURITY DEFINER`, locked `search_path = ''`, `EXECUTE` revoked from `public`/`anon`/`authenticated`).
   - Removed duplicate API-layer `writeAudit()` calls from `supabase-governance-repository.ts` for trigger-backed mutations.
   - Backfilled 1 real missing `project.created` event directly from `public.projects`.
3. **Server-side filtering, safe metadata & cursor pagination (`GET /v1/workspaces/:workspaceId/audit-events`):**
   - Added `auditEventsQuerySchema` (`limit` `1..100`, `cursor`, `outcome`, `category`, `resourceType`).
   - Implemented stable `created_at DESC, id DESC` cursor pagination (`limit + 1` fetch) in both `InMemoryGovernanceRepository` and `SupabaseGovernanceRepository`, returning `{ events, nextCursor, hasMore }` with sanitized `metadata`.
   - Enforces `audit:read` + RLS **before** filtering/pagination; rejects malformed cursors with `400`.
4. **Activity Timeline & Page UI:**
   - **Overview** fetches strictly `limit=5` recent events.
   - **Activity** ([`WorkspaceActivityPage.tsx`](../../apps/web/src/features/workspaces/WorkspaceActivityPage.tsx)) uses real cursor-based `Previous` / `Next` pagination (`20`/page), `Category` / `Outcome` filters, mobile `Sheet`, and `Refresh` control.
   - **Timeline** ([`WorkspaceActivityTimeline.tsx`](../../apps/web/src/features/workspaces/WorkspaceActivityTimeline.tsx)) displays real resource names from sanitized metadata (`"Chintu created the project ABCD Test"`), `UserAvatar` / `System` / `Unavailable user` actor resolution, date grouping, and icon-only expandable safe details (`Collapsible`).

## 2. Coverage Summary

See complete 57-route breakdown in [`audit-event-coverage-matrix.md`](./audit-event-coverage-matrix.md).

- **Active workspace/project governance mutations covered:** `17 / 17` live non-cascading governance operations.
- **Unresolved gaps (documented, not fabricated):** `16` direct-PG studio/collection mutations lack audit triggers because `DATABASE_URL` is not configured in this environment.
- **Telemetry / security separation:** High-frequency sync/benchmark/observability routes remain separate from `workspace_audit_events`; global auth/security rejections remain in `public.security_events`.
- **Supabase Cloud status:** `trg_projects_audit` and `trg_workspaces_audit` verified live; `20261231021000` recorded in `supabase_migrations.schema_migrations`; no unapproved schema drops or RLS weakening performed.
- **Local-only preferences:** Workspace avatar customization stays in `localStorage` until cloud storage/schema is approved.
