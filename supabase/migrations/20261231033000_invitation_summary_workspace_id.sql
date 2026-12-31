-- SyncLab — Include workspace.id in invitation summary RPC
--
-- Ensures the public invitation acceptance page seeds its deterministic
-- WorkspaceAvatar with the exact same `workspace.id` used everywhere else in
-- SyncLab (sidebar, overview, workspaces list, share dialog, settings) rather
-- than hashing `workspace.slug`.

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
      'id', v_ws.id,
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
