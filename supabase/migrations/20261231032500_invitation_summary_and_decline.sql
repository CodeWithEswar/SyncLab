-- SyncLab — Invitation Summary, Declined Status & Recipient Decline RPC
--
-- Adds:
--   1. `declined` value to `public.invitation_status` enum (distinguishes recipient decline from inviter revoke).
--   2. `public.get_invitation_summary_by_token_hash(text)` — read-only minimal summary for public acceptance UI.
--      Returns masked recipient email, workspace identity/avatar, inviter display name/avatar, role, status, expiry.
--      Never returns `token_hash`, raw `email_normalized`, private projects, or member lists.
--   3. `public.decline_workspace_invitation_tx(text, text, text)` — authenticated recipient-verified decline RPC.
--      Atomically updates status to `declined` and records `invitation.declined` audit event.

alter type public.invitation_status add value if not exists 'declined';

create or replace function public.get_invitation_summary_by_token_hash(
  p_token_hash text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inv public.workspace_invitations;
  v_ws public.workspaces;
  v_inviter_name text;
  v_inviter_avatar text;
  v_effective_status text;
  v_local text;
  v_domain text;
  v_masked text;
begin
  if p_token_hash is null or char_length(p_token_hash) <> 64 then
    return null;
  end if;

  select * into v_inv
  from public.workspace_invitations
  where token_hash = p_token_hash
  limit 1;

  if not found then
    return null;
  end if;

  select * into v_ws
  from public.workspaces
  where id = v_inv.workspace_id
  limit 1;

  if not found then
    return null;
  end if;

  select coalesce(p.display_name, 'SyncLab Member'), p.avatar_url
    into v_inviter_name, v_inviter_avatar
  from public.profiles p
  where p.id = v_inv.invited_by
  limit 1;

  v_effective_status := case
    when v_inv.status = 'pending' and v_inv.expires_at <= now() then 'expired'
    else v_inv.status::text
  end;

  v_local := split_part(v_inv.email_normalized, '@', 1);
  v_domain := split_part(v_inv.email_normalized, '@', 2);
  v_masked := case
    when char_length(v_local) <= 1 then left(v_local, 1) || '***@' || v_domain
    else left(v_local, 1) || '***' || right(v_local, 1) || '@' || v_domain
  end;

  return jsonb_build_object(
    'status', v_effective_status,
    'role', v_inv.role,
    'expires_at', v_inv.expires_at,
    'email_masked', v_masked,
    'workspace', jsonb_build_object(
      'name', v_ws.name,
      'slug', v_ws.slug,
      'type', v_ws.type,
      'status', v_ws.status,
      'avatar_config', v_ws.avatar_config
    ),
    'inviter', jsonb_build_object(
      'display_name', coalesce(v_inviter_name, 'SyncLab Member'),
      'avatar_url', v_inviter_avatar
    )
  );
end;
$$;

revoke all on function public.get_invitation_summary_by_token_hash(text) from public;
grant execute on function public.get_invitation_summary_by_token_hash(text) to anon, authenticated;

create or replace function public.decline_workspace_invitation_tx(
  p_token_hash text,
  p_verified_email text,
  p_request_id text default 'rpc-decline-invitation'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_inv public.workspace_invitations;
  v_ws_name text;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  select * into v_inv
  from public.workspace_invitations
  where token_hash = p_token_hash
  for update;

  if not found then
    raise exception 'INVITATION_INVALID' using errcode = 'P0002';
  end if;
  if v_inv.status = 'revoked' then
    raise exception 'INVITATION_REVOKED' using errcode = '55000';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'INVITATION_INVALID' using errcode = '55000';
  end if;
  if v_inv.expires_at <= now() then
    update public.workspace_invitations set status = 'expired' where id = v_inv.id;
    raise exception 'INVITATION_EXPIRED' using errcode = '55000';
  end if;
  if lower(btrim(p_verified_email)) <> v_inv.email_normalized then
    raise exception 'INVITATION_IDENTITY_MISMATCH' using errcode = '42501';
  end if;

  select w.name into v_ws_name from public.workspaces w where w.id = v_inv.workspace_id;

  update public.workspace_invitations
  set status = 'declined'
  where id = v_inv.id;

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
    v_inv.workspace_id,
    v_actor,
    'invitation.declined',
    'invitation',
    v_inv.id,
    'success',
    jsonb_build_object('role', v_inv.role::text),
    left(coalesce(p_request_id, 'rpc-decline-invitation'), 128)
  );

  return jsonb_build_object('ok', true, 'workspace_name', coalesce(v_ws_name, 'Workspace'));
end;
$$;

revoke all on function public.decline_workspace_invitation_tx(text, text, text) from public, anon;
grant execute on function public.decline_workspace_invitation_tx(text, text, text) to authenticated;
