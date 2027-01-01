-- Registration only. Runtime liveness belongs to the browser.
alter table public.devices add column registration_key uuid;
create unique index devices_registration_retry on public.devices
(workspace_id, project_id, created_by, registration_key) where registration_key is not null;

update public.devices set replica_id=coalesce(replica_id,'rep-'||id::text),
 incarnation_id=coalesce(incarnation_id,gen_random_uuid())
 where device_type='virtual' and (replica_id is null or incarnation_id is null);

grant insert(device_profile,registration_key) on public.devices to authenticated;
grant update(device_profile) on public.devices to authenticated;

create function private.admit_virtual_device() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.device_type <> 'virtual' then return new; end if;
 perform 1 from public.projects p join public.workspaces w on w.id=p.workspace_id
 where p.workspace_id=new.workspace_id and p.id=new.project_id and p.status='active' and w.status='active'
 for update of p;
 if not found then raise exception 'Inactive project' using errcode='42501'; end if;
 if tg_op='INSERT' then
   new.replica_id := 'rep-'||new.id::text;
   new.incarnation_id := gen_random_uuid();
 elsif old.status='decommissioned' and new.status<>'decommissioned' then
   raise exception 'Retired device';
 end if;
 if new.status<>'decommissioned' and tg_op='INSERT' and
 (select count(*) from public.devices where workspace_id=new.workspace_id and project_id=new.project_id
 and device_type='virtual' and status<>'decommissioned' and retired_at is null)>=10
 then raise exception 'Device quota reached' using errcode='PVD10'; end if;
 return new;
end $$;
revoke all on function private.admit_virtual_device() from public;
create trigger admit_virtual_device before insert or update on public.devices
for each row execute function private.admit_virtual_device();

create function private.audit_virtual_device() returns trigger
language plpgsql security definer set search_path='' as $$
declare action_name text;
begin
 if new.device_type <> 'virtual' then return new; end if;
 if tg_op='INSERT' then action_name:='device.registered';
 elsif old.name is distinct from new.name or old.device_profile is distinct from new.device_profile
 or old.metadata is distinct from new.metadata or old.status is distinct from new.status then action_name:='device.updated';
 else return new; end if;
 insert into public.workspace_audit_events(workspace_id,actor_id,action,resource_type,resource_id,outcome,metadata,request_id)
 values(new.workspace_id,auth.uid(),action_name,'device',new.id,'success',jsonb_build_object('projectId',new.project_id),gen_random_uuid()::text);
 if tg_op='INSERT' and new.status<>'decommissioned' and
 (select count(*) from public.devices where workspace_id=new.workspace_id and project_id=new.project_id
 and device_type='virtual' and status<>'decommissioned' and retired_at is null)=10 then
   insert into public.workspace_audit_events(workspace_id,actor_id,action,resource_type,resource_id,outcome,metadata,request_id)
   values(new.workspace_id,auth.uid(),'project.device_quota_reached','project',new.project_id,'success','{}',gen_random_uuid()::text);
 end if;
 return new;
end $$;
revoke all on function private.audit_virtual_device() from public;
create trigger audit_virtual_device after insert or update on public.devices
for each row execute function private.audit_virtual_device();
-- Extend the existing trusted event dispatcher, retaining preferences, membership and deduplication.
create or replace function private.dispatch_audit_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text;
  v_severity text := 'info';
  v_policy text := 'none';
  v_mandatory boolean := false;
  v_suppress_self boolean := true;
  v_ws_name text;
  v_ws_slug text;
  v_proj_id uuid := null;
  v_proj_name text := null;
  v_proj_slug text := null;
  v_actor_name text := 'A member';
  v_title text;
  v_message text;
  v_role text;
  v_to_role text;
  v_meta jsonb;
  v_recipients uuid[] := array[]::uuid[];
  v_uid uuid;
  v_pref_enabled boolean;
begin
  -- Ignore non-success audit rows (denied/failure attempts do not spam member inboxes).
  if new.outcome <> 'success' then
    return new;
  end if;

  -- Map registered actions to policy (mirrors @synclab/permissions NOTIFICATION_EVENT_REGISTRY).
  case new.action
    when 'workspace.updated' then
      v_category := 'workspace'; v_severity := 'info'; v_policy := 'workspace_admins_except_actor';
    when 'workspace.archived' then
      v_category := 'workspace'; v_severity := 'warning'; v_policy := 'workspace_members_except_actor';
    when 'workspace.restored' then
      v_category := 'workspace'; v_severity := 'success'; v_policy := 'workspace_members_except_actor';
    when 'ownership.transferred' then
      v_category := 'permissions'; v_severity := 'critical'; v_policy := 'affected_user_and_admins_except_actor';
      v_mandatory := true; v_suppress_self := false;
    when 'project.device_quota_reached' then
      v_category := 'project'; v_severity := 'warning'; v_policy := 'workspace_admins_except_actor';
    when 'project.created' then
      v_category := 'project'; v_severity := 'info'; v_policy := 'workspace_members_except_actor';
    when 'project.updated' then
      v_category := 'project'; v_severity := 'info'; v_policy := 'workspace_admins_except_actor';
    when 'project.archived' then
      v_category := 'project'; v_severity := 'warning'; v_policy := 'workspace_members_except_actor';
    when 'project.restored' then
      v_category := 'project'; v_severity := 'success'; v_policy := 'workspace_members_except_actor';
    when 'project.deleted' then
      v_category := 'project'; v_severity := 'warning'; v_policy := 'workspace_admins_except_actor';
    when 'member.joined' then
      v_category := 'membership'; v_severity := 'success'; v_policy := 'workspace_admins_except_actor';
    when 'member.left' then
      v_category := 'membership'; v_severity := 'info'; v_policy := 'workspace_admins_except_actor';
    when 'member.removed' then
      v_category := 'permissions'; v_severity := 'warning'; v_policy := 'affected_user_and_admins_except_actor';
      v_mandatory := true;
    when 'member.role_changed' then
      v_category := 'permissions'; v_severity := 'attention'; v_policy := 'affected_user_and_admins_except_actor';
      v_mandatory := true;
    when 'invitation.accepted' then
      v_category := 'invitation'; v_severity := 'success'; v_policy := 'workspace_admins_except_actor';
    when 'invitation.declined' then
      v_category := 'invitation'; v_severity := 'info'; v_policy := 'workspace_admins_except_actor';
    when 'invitation.revoked' then
      v_category := 'invitation'; v_severity := 'warning'; v_policy := 'workspace_admins_except_actor';
    else
      -- Explicitly suppressed routine events (workspace.created, avatar_updated, invitation.created/reissued/expired).
      return new;
  end case;

  select w.name, w.slug into v_ws_name, v_ws_slug
  from public.workspaces w
  where w.id = new.workspace_id;

  v_ws_name := coalesce(v_ws_name, nullif(btrim(new.metadata->>'name'), ''), 'Workspace');

  if new.actor_id is not null then
    select coalesce(nullif(btrim(p.display_name), ''), 'A member')
      into v_actor_name
    from public.profiles p
    where p.id = new.actor_id;
    v_actor_name := coalesce(v_actor_name, 'A member');
  else
    v_actor_name := 'System';
  end if;

  if new.resource_type = 'project' and new.resource_id is not null then
    select p.id, p.name, p.slug into v_proj_id, v_proj_name, v_proj_slug
    from public.projects p
    where p.id = new.resource_id;
    v_proj_name := coalesce(v_proj_name, nullif(btrim(new.metadata->>'name'), ''), 'Project');
    v_proj_slug := coalesce(v_proj_slug, nullif(btrim(new.metadata->>'slug'), ''));
  end if;

  v_role := nullif(btrim(new.metadata->>'role'), '');
  v_to_role := nullif(btrim(new.metadata->>'toRole'), '');

  -- Build safe non-sensitive presentation snapshot (zero emails, tokens, or secrets).
  v_meta := jsonb_strip_nulls(jsonb_build_object(
    'workspaceName', left(v_ws_name, 120),
    'workspaceSlug', case when v_ws_slug is not null then left(v_ws_slug, 64) else null end,
    'projectName', case when v_proj_name is not null then left(v_proj_name, 120) else null end,
    'projectSlug', case when v_proj_slug is not null then left(v_proj_slug, 64) else null end,
    'role', case when v_role is not null then left(v_role, 32) else null end,
    'toRole', case when v_to_role is not null then left(v_to_role, 32) else null end
  ));

  -- Resolve concise title and message.
  case new.action
    when 'workspace.updated' then
      v_title := left(v_ws_name || ' settings updated', 160);
      v_message := left(v_actor_name || ' updated workspace details.', 400);
    when 'workspace.archived' then
      v_title := left(v_ws_name || ' was archived', 160);
      v_message := left(v_actor_name || ' set this workspace to read-only.', 400);
    when 'workspace.restored' then
      v_title := left(v_ws_name || ' was restored', 160);
      v_message := left(v_actor_name || ' restored this workspace to active status.', 400);
    when 'ownership.transferred' then
      v_title := left('Ownership transferred for ' || v_ws_name, 160);
      v_message := left(v_actor_name || ' transferred workspace ownership.', 400);
    when 'project.device_quota_reached' then
      v_title := left('Device quota reached in ' || coalesce(v_proj_name, 'Project'),160);
      v_message := 'All ten virtual device registrations are in use. Review the project device registry.';
    when 'project.created' then
      v_title := left('New project: ' || coalesce(v_proj_name, 'Project'), 160);
      v_message := left(v_actor_name || ' created a project in ' || v_ws_name || '.', 400);
    when 'project.updated' then
      v_title := left(coalesce(v_proj_name, 'Project') || ' updated', 160);
      v_message := left(v_actor_name || ' updated project details in ' || v_ws_name || '.', 400);
    when 'project.archived' then
      v_title := left(coalesce(v_proj_name, 'Project') || ' archived', 160);
      v_message := left(v_actor_name || ' archived this project in ' || v_ws_name || '.', 400);
    when 'project.restored' then
      v_title := left(coalesce(v_proj_name, 'Project') || ' restored', 160);
      v_message := left(v_actor_name || ' restored this project in ' || v_ws_name || '.', 400);
    when 'project.deleted' then
      v_title := left(coalesce(v_proj_name, 'Project') || ' deleted', 160);
      v_message := left(v_actor_name || ' deleted a project in ' || v_ws_name || '.', 400);
    when 'member.joined' then
      v_title := left('New member joined ' || v_ws_name, 160);
      v_message := left(v_actor_name || ' joined as ' || coalesce(v_role, 'member') || '.', 400);
    when 'member.left' then
      v_title := left('Member left ' || v_ws_name, 160);
      v_message := left(v_actor_name || ' left the workspace.', 400);
    when 'member.removed' then
      v_title := left('Member removed from ' || v_ws_name, 160);
      v_message := left(v_actor_name || ' updated membership access in ' || v_ws_name || '.', 400);
    when 'member.role_changed' then
      v_title := left('Role changed in ' || v_ws_name, 160);
      v_message := left(v_actor_name || ' changed a member role to ' || coalesce(v_to_role, 'updated') || '.', 400);
    when 'invitation.accepted' then
      v_title := left('Invitation accepted', 160);
      v_message := left(v_actor_name || ' accepted the invitation to ' || v_ws_name || '.', 400);
    when 'invitation.declined' then
      v_title := left('Invitation declined', 160);
      v_message := left('A recipient declined their invitation to ' || v_ws_name || '.', 400);
    when 'invitation.revoked' then
      v_title := left('Invitation revoked', 160);
      v_message := left(v_actor_name || ' revoked a pending invitation in ' || v_ws_name || '.', 400);
  end case;

  -- Resolve authorized recipients strictly on trusted backend.
  if v_policy = 'workspace_members_except_actor' then
    select coalesce(array_agg(distinct wm.user_id), array[]::uuid[])
      into v_recipients
    from public.workspace_members wm
    where wm.workspace_id = new.workspace_id
      and wm.status = 'active'
      and (not v_suppress_self or new.actor_id is null or wm.user_id <> new.actor_id);
  elsif v_policy = 'workspace_admins_except_actor' then
    select coalesce(array_agg(distinct wm.user_id), array[]::uuid[])
      into v_recipients
    from public.workspace_members wm
    where wm.workspace_id = new.workspace_id
      and wm.status = 'active'
      and wm.role in ('owner', 'admin')
      and (not v_suppress_self or new.actor_id is null or wm.user_id <> new.actor_id);
  elsif v_policy = 'affected_user_and_admins_except_actor' then
    select coalesce(array_agg(distinct u_id), array[]::uuid[])
      into v_recipients
    from (
      select wm.user_id as u_id
      from public.workspace_members wm
      where wm.workspace_id = new.workspace_id
        and wm.status = 'active'
        and wm.role in ('owner', 'admin')
      union
      select new.resource_id as u_id
      where new.resource_id is not null
    ) r
    where u_id is not null
      and (not v_suppress_self or new.actor_id is null or u_id <> new.actor_id);
  end if;

  -- Deliver idempotently per recipient respecting category preferences (except mandatory security).
  foreach v_uid in array v_recipients loop
    if v_mandatory then
      v_pref_enabled := true;
    else
      select coalesce((np.enabled_categories->>v_category)::boolean, true)
        into v_pref_enabled
      from public.notification_preferences np
      where np.user_id = v_uid;
      v_pref_enabled := coalesce(v_pref_enabled, true);
    end if;

    if not v_pref_enabled then
      continue;
    end if;

    insert into public.notifications (
      recipient_user_id,
      source_event_id,
      event_type,
      category,
      severity,
      workspace_id,
      project_id,
      actor_id,
      title,
      message,
      resource_type,
      resource_id,
      metadata,
      dedup_key
    )
    values (
      v_uid,
      new.id,
      new.action,
      v_category,
      v_severity,
      new.workspace_id,
      v_proj_id,
      new.actor_id,
      v_title,
      v_message,
      new.resource_type,
      new.resource_id,
      v_meta,
      'audit:' || new.id::text
    )
    on conflict (recipient_user_id, dedup_key) do nothing;
  end loop;

  return new;
end;
$$;