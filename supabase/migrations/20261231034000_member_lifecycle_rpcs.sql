-- SyncLab — Atomic User-JWT Member Leave / Removal RPC
--
-- Why:
--   Previously, `removeMember` (used by `POST /v1/workspaces/:id/leave` and
--   `DELETE /v1/workspaces/:id/members/:memberId`) called `this.requirePrivileged()`,
--   which returned HTTP 503 ("DATABASE_UNAVAILABLE") when `SUPABASE_SECRET_KEY`
--   is not configured in the API server.
--
-- Security:
--   - `security definer` with locked `set search_path = ''`.
--   - Execute revoked from `public` and `anon`; granted only to `authenticated`.
--   - Enforces workspace existence, `type = 'team'`, `status = 'active'`,
--     caller membership, owner-cannot-leave invariant, and exact role hierarchy
--     (`admin` cannot remove `admin`/`owner`; only `owner` can remove `admin`).
--   - Atomically marks membership `removed` and inserts `member.left` or
--     `member.removed` audit event with non-sensitive metadata (`role` only).

create or replace function public.remove_workspace_member_tx(
  p_workspace_id uuid,
  p_target_user_id uuid,
  p_action text,
  p_request_id text default 'rpc-remove-member'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role public.workspace_role;
  v_target_role public.workspace_role;
  v_ws_type public.workspace_type;
  v_ws_status public.workspace_status;
  v_is_self boolean;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  if p_action not in ('member.left', 'member.removed') then
    raise exception 'INVALID_ACTION' using errcode = '22023';
  end if;

  select w.type, w.status
    into v_ws_type, v_ws_status
  from public.workspaces w
  where w.id = p_workspace_id
  for share;

  if v_ws_type is null then
    raise exception 'WORKSPACE_NOT_FOUND' using errcode = 'P0002';
  end if;

  select wm.role
    into v_actor_role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_actor
    and wm.status = 'active';

  if v_actor_role is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_ws_type <> 'team' or v_ws_status <> 'active' then
    raise exception 'WORKSPACE_ARCHIVED' using errcode = '42501';
  end if;

  v_is_self := (p_target_user_id = v_actor);

  if p_action = 'member.left' and not v_is_self then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select wm.role
    into v_target_role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = p_target_user_id
    and wm.status = 'active'
  for update;

  if v_target_role is null then
    raise exception 'MEMBER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_target_role = 'owner' then
    raise exception 'OWNER_CANNOT_LEAVE' using errcode = '42501';
  end if;

  if not v_is_self then
    if v_actor_role not in ('owner', 'admin') then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    if v_actor_role = 'admin' and v_target_role = 'admin' then
      raise exception 'TARGET_ROLE_RESTRICTED' using errcode = '42501';
    end if;
  end if;

  update public.workspace_members
  set status = 'removed',
      updated_at = now()
  where workspace_id = p_workspace_id
    and user_id = p_target_user_id
    and status = 'active';

  insert into public.workspace_audit_events (
    workspace_id,
    actor_id,
    action,
    resource_type,
    resource_id,
    outcome,
    metadata,
    request_id
  )
  values (
    p_workspace_id,
    v_actor,
    p_action,
    'member',
    p_target_user_id,
    'success',
    jsonb_build_object('role', v_target_role::text),
    left(coalesce(p_request_id, 'rpc-remove-member'), 128)
  );
end;
$$;

revoke all on function public.remove_workspace_member_tx(uuid, uuid, text, text) from public, anon;
grant execute on function public.remove_workspace_member_tx(uuid, uuid, text, text) to authenticated;
