# ADR-0019: RLS Enforcement, Private Trigger Schema & Guest Isolation

- **Status:** Accepted (live Postgres test pending external DB)
- **Date:** 2026-12-28
- **Scope:** `supabase/migrations/`, `apps/api`, `apps/web`

## Decision

- Enable RLS on `profiles`, `user_preferences`, and `security_events` with explicit `TO authenticated` + `(select auth.uid())` predicates (no deprecated `auth.role()`, no `user_metadata` in policies).
- Place `SECURITY DEFINER` provisioning helper (`private.handle_new_user()`) inside non-exposed schema `private` with `SET search_path = ''` and revoked `EXECUTE`.
- Use user-scoped Supabase clients (forwarding verified bearer tokens) for API profile operations so RLS defends even API code paths.
- Keep guest mode strictly local (`sessionStorage`), with zero anonymous DB writes and zero silent transfer into authenticated accounts.
