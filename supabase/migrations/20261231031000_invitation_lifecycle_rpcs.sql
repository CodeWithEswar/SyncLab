-- SyncLab — Atomic User-JWT Invitation Lifecycle RPCs
--
-- Why:
--   Previously, `createInvitation`, `revokeInvitation`, and `reissueInvitation`
--   required `SUPABASE_SECRET_KEY` (`this.requirePrivileged()`). When the API runs
--   with only `SUPABASE_URL` + `SUPABASE_PUBLISHABLE_KEY`, creating invitations
--   returned HTTP 503 ("DATABASE_UNAVAILABLE"), preventing link and QR generation.
--
-- Security:
--   - All 3 RPCs are `security definer` with locked `set search_path = ''`.
--   - Execute is revoked from `public` and `anon`, granted only to `authenticated`.
--   - Every RPC independently checks `(select auth.uid())`, workspace existence,
--     `type = 'team'`, `status = 'active'`, caller role (`owner`/`admin`), and
--     blocks `owner` invitations or `admin` managing/inviting `admin`.
--   - Returns safe JSON omitting `token_hash` completely.
--   - Writes atomic audit events with non-sensitive metadata (`role` only; no emails or tokens).

create or replace function public.create_workspace_invitation_tx(
  p_workspace_id uuid,
  p_email_normalized text,
  p_role public.workspace_role,
  p_token_hash text,
  p_expires_at timestamptz,
  p_request_id text default 'rpc-create-invitation'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role public.workspace_role;
  v_ws_type public.workspace_type;
  v_ws_status public.workspace_status;
  v_email text := lower(btrim(p_email_normalized));
  v_inv public.workspace_invitations;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select w.type, w.status into v_ws_type, v_ws_status
  from public.workspaces w
  where w.id = p_workspace_id;

  if v_ws_type is null then
    raise exception 'WORKSPACE_NOT_FOUND' using errcode = 'P0002';
  end if;

  v_actor_role := private.workspace_role_of(p_workspace_id, v_actor);
  if v_actor_role is null or v_actor_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_ws_type <> 'team' or v_ws_status <> 'active' then
    raise exception 'WORKSPACE_ARCHIVED' using errcode = '42501';
  end if;

  if p_role = 'owner' then
    raise exception 'CANNOT_INVITE_OWNER' using errcode = '42501';
  end if;

  if v_actor_role = 'admin' and p_role = 'admin' then
    raise exception 'TARGET_ROLE_RESTRICTED' using errcode = '42501';
  end if;

  insert into public.workspace_invitations (
    workspace_id,
    email_normalized,
    role,
    token_hash,
    invited_by,
    expires_at
  )
  values (
    p_workspace_id,
    v_email,
    p_role,
    p_token_hash,
    v_actor,
    p_expires_at
  )
  returning * into v_inv;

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
    'invitation.created',
    'invitation',
    v_inv.id,
    'success',
    jsonb_build_object('role', v_inv.role::text),
    left(coalesce(p_request_id, 'rpc-create-invitation'), 128)
  );

  return jsonb_build_object(
    'id', v_inv.id,
    'workspace_id', v_inv.workspace_id,
    'email_normalized', v_inv.email_normalized,
    'role', v_inv.role,
    'invited_by', v_inv.invited_by,
    'status', v_inv.status,
    'expires_at', v_inv.expires_at,
    'accepted_by', v_inv.accepted_by,
    'accepted_at', v_inv.accepted_at,
    'created_at', v_inv.created_at
  );
end;
$$;

revoke all on function public.create_workspace_invitation_tx(uuid, text, public.workspace_role, text, timestamptz, text) from public, anon;
grant execute on function public.create_workspace_invitation_tx(uuid, text, public.workspace_role, text, timestamptz, text) to authenticated;

create or replace function public.revoke_workspace_invitation_tx(
  p_workspace_id uuid,
  p_invitation_id uuid,
  p_request_id text default 'rpc-revoke-invitation'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role public.workspace_role;
  v_ws_status public.workspace_status;
  v_inv public.workspace_invitations;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select w.status into v_ws_status
  from public.workspaces w
  where w.id = p_workspace_id;

  v_actor_role := private.workspace_role_of(p_workspace_id, v_actor);
  if v_actor_role is null or v_actor_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_ws_status is distinct from 'active' then
    raise exception 'WORKSPACE_ARCHIVED' using errcode = '42501';
  end if;

  select * into v_inv
  from public.workspace_invitations
  where workspace_id = p_workspace_id and id = p_invitation_id
  for update;

  if v_inv.id is null then
    raise exception 'INVITATION_INVALID' using errcode = 'P0002';
  end if;

  if v_actor_role = 'admin' and v_inv.role = 'admin' then
    raise exception 'TARGET_ROLE_RESTRICTED' using errcode = '42501';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'INVITATION_ALREADY_ACCEPTED' using errcode = '42501';
  end if;

  update public.workspace_invitations
  set status = 'revoked'
  where id = v_inv.id
  returning * into v_inv;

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
    'invitation.revoked',
    'invitation',
    v_inv.id,
    'success',
    jsonb_build_object('role', v_inv.role::text),
    left(coalesce(p_request_id, 'rpc-revoke-invitation'), 128)
  );

  return jsonb_build_object(
    'id', v_inv.id,
    'workspace_id', v_inv.workspace_id,
    'email_normalized', v_inv.email_normalized,
    'role', v_inv.role,
    'invited_by', v_inv.invited_by,
    'status', v_inv.status,
    'expires_at', v_inv.expires_at,
    'accepted_by', v_inv.accepted_by,
    'accepted_at', v_inv.accepted_at,
    'created_at', v_inv.created_at
  );
end;
$$;

revoke all on function public.revoke_workspace_invitation_tx(uuid, uuid, text) from public, anon;
grant execute on function public.revoke_workspace_invitation_tx(uuid, uuid, text) to authenticated;

create or replace function public.reissue_workspace_invitation_tx(
  p_workspace_id uuid,
  p_invitation_id uuid,
  p_new_token_hash text,
  p_new_expires_at timestamptz,
  p_request_id text default 'rpc-reissue-invitation'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role public.workspace_role;
  v_ws_status public.workspace_status;
  v_inv public.workspace_invitations;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select w.status into v_ws_status
  from public.workspaces w
  where w.id = p_workspace_id;

  v_actor_role := private.workspace_role_of(p_workspace_id, v_actor);
  if v_actor_role is null or v_actor_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_ws_status is distinct from 'active' then
    raise exception 'WORKSPACE_ARCHIVED' using errcode = '42501';
  end if;

  select * into v_inv
  from public.workspace_invitations
  where workspace_id = p_workspace_id and id = p_invitation_id
  for update;

  if v_inv.id is null then
    raise exception 'INVITATION_INVALID' using errcode = 'P0002';
  end if;

  if v_actor_role = 'admin' and v_inv.role = 'admin' then
    raise exception 'TARGET_ROLE_RESTRICTED' using errcode = '42501';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'INVITATION_ALREADY_ACCEPTED' using errcode = '42501';
  end if;

  update public.workspace_invitations
  set token_hash = p_new_token_hash,
      expires_at = p_new_expires_at,
      status = 'pending'
  where id = v_inv.id
  returning * into v_inv;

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
    'invitation.reissued',
    'invitation',
    v_inv.id,
    'success',
    jsonb_build_object('role', v_inv.role::text),
    left(coalesce(p_request_id, 'rpc-reissue-invitation'), 128)
  );

  return jsonb_build_object(
    'id', v_inv.id,
    'workspace_id', v_inv.workspace_id,
    'email_normalized', v_inv.email_normalized,
    'role', v_inv.role,
    'invited_by', v_inv.invited_by,
    'status', v_inv.status,
    'expires_at', v_inv.expires_at,
    'accepted_by', v_inv.accepted_by,
    'accepted_at', v_inv.accepted_at,
    'created_at', v_inv.created_at
  );
end;
$$;

revoke all on function public.reissue_workspace_invitation_tx(uuid, uuid, text, timestamptz, text) from public, anon;
grant execute on function public.reissue_workspace_invitation_tx(uuid, uuid, text, timestamptz, text) to authenticated;
