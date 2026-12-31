-- Fix P1: Authenticated users received 42501 "permission denied for function workspace_role_of"
-- when querying /v1/workspaces (and 35 RLS policies across Phase 05/06 tables) because
-- 20261228130000_phase05_workspaces_and_governance.sql revoked EXECUTE from authenticated.
--
-- Defense-in-depth:
--   1. Scope private.workspace_role_of to the calling user (p_user_id = (select auth.uid()))
--      so an authenticated role can never query another user's workspace role directly.
--   2. Grant USAGE on schema private and EXECUTE on workspace_role_of to authenticated only
--      (private is NOT an exposed PostgREST schema, so this exposes zero RPC endpoints).
--   3. Do NOT grant anything to anon or public.

create or replace function private.workspace_role_of(p_workspace_id uuid, p_user_id uuid)
returns public.workspace_role
language sql
stable
security definer
set search_path = ''
as $$
  select wm.role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = p_user_id
    and p_user_id = (select auth.uid())
    and wm.status = 'active'
  limit 1;
$$;

grant usage on schema private to authenticated;
revoke execute on function private.workspace_role_of(uuid, uuid) from public, anon;
grant execute on function private.workspace_role_of(uuid, uuid) to authenticated;
