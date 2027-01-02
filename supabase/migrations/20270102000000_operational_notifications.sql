-- SyncLab — Operational Notifications & Persistent Alert Lifecycle
--
-- Extends the canonical notification pipeline (`workspace_audit_events` ->
-- `private.dispatch_audit_notification()` -> `public.notifications` ->
-- `supabase_realtime`) without creating a duplicate notification or event bus.
--
-- Changes:
--   1. Adds `'operations'` category to `public.notifications`.
--   2. Adds `public.observability_alert_rules` and `public.observability_alert_instances`
--      with strict RLS, deduplication, and independent `acknowledged_at` / `resolved_at`
--      lifecycle (reading a notification never acknowledges or resolves an alert).
--   3. Extends `private.dispatch_audit_notification()` for operational runtime events
--      (`protocol.*`, `storage.*`, `sync.*`, `conflict.*`, `observability.*`).

alter table public.notifications
  drop constraint if exists notifications_category_check;

alter table public.notifications
  add constraint notifications_category_check
  check (category in ('workspace', 'project', 'membership', 'invitation', 'permissions', 'operations'));

create table if not exists public.observability_alert_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  rule_key text not null check (char_length(rule_key) between 1 and 80),
  metric_name text not null check (char_length(metric_name) between 1 and 120),
  comparator text not null check (comparator in ('gt', 'gte', 'lt')),
  threshold numeric not null,
  min_samples integer not null default 1 check (min_samples >= 1),
  cooldown_seconds integer not null default 300 check (cooldown_seconds >= 0),
  severity text not null default 'warning' check (severity in ('attention', 'warning', 'critical')),
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint observability_alert_rules_scope_key_unique unique (workspace_id, project_id, rule_key)
);

create table if not exists public.observability_alert_instances (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid references public.observability_alert_rules(id) on delete set null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  scope_key text not null check (char_length(scope_key) between 1 and 160),
  component text not null check (char_length(component) between 1 and 80),
  severity text not null check (severity in ('attention', 'warning', 'critical')),
  state text not null check (state in ('firing', 'acknowledged', 'resolved', 'suppressed')),
  title text not null check (char_length(title) between 1 and 160),
  summary text not null check (char_length(summary) between 1 and 400),
  observed_value numeric,
  occurrences integer not null default 1 check (occurrences >= 1),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null
);

create unique index if not exists observability_alert_instances_active_dedup_idx
  on public.observability_alert_instances (workspace_id, coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid), scope_key)
  where state in ('firing', 'acknowledged');

alter table public.observability_alert_rules enable row level security;
alter table public.observability_alert_instances enable row level security;

revoke all on table public.observability_alert_rules from public, anon, authenticated;
revoke all on table public.observability_alert_instances from public, anon, authenticated;

grant select on table public.observability_alert_rules to authenticated;
grant select on table public.observability_alert_instances to authenticated;

drop policy if exists alert_rules_member_select on public.observability_alert_rules;
create policy alert_rules_member_select
  on public.observability_alert_rules
  for select
  to authenticated
  using (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = observability_alert_rules.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.status = 'active'
    )
  );

drop policy if exists alert_instances_member_select on public.observability_alert_instances;
create policy alert_instances_member_select
  on public.observability_alert_instances
  for select
  to authenticated
  using (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = observability_alert_instances.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.status = 'active'
    )
  );

-- Extend authoritative audit-to-notification dispatcher for operational runtime events.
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
  v_error_code text;
  v_component text;
  v_device_name text;
  v_meta jsonb;
  v_recipients uuid[] := array[]::uuid[];
  v_uid uuid;
  v_pref_enabled boolean;
begin
  if new.outcome <> 'success' then
    return new;
  end if;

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
    -- Operational runtime & alert events (mirrors @synclab/permissions NOTIFICATION_EVENT_REGISTRY)
    when 'protocol.version_incompatible' then
      v_category := 'operations'; v_severity := 'warning'; v_policy := 'workspace_admins_except_actor'; v_suppress_self := false;
    when 'protocol.fingerprint_mismatch' then
      v_category := 'operations'; v_severity := 'critical'; v_policy := 'workspace_admins_except_actor'; v_suppress_self := false;
    when 'storage.initialization_failed' then
      v_category := 'operations'; v_severity := 'warning'; v_policy := 'affected_user_only'; v_suppress_self := false;
    when 'storage.pool_exhausted' then
      v_category := 'operations'; v_severity := 'critical'; v_policy := 'affected_user_only'; v_suppress_self := false;
    when 'storage.recovery_completed' then
      v_category := 'operations'; v_severity := 'success'; v_policy := 'affected_user_only'; v_suppress_self := false;
    when 'sync.push_failed' then
      v_category := 'operations'; v_severity := 'warning'; v_policy := 'affected_user_only'; v_suppress_self := false;
    when 'sync.outcome_unknown' then
      v_category := 'operations'; v_severity := 'warning'; v_policy := 'affected_user_only'; v_suppress_self := false;
    when 'sync.recovered' then
      v_category := 'operations'; v_severity := 'success'; v_policy := 'affected_user_only'; v_suppress_self := false;
    when 'conflict.resolution_required' then
      v_category := 'operations'; v_severity := 'attention'; v_policy := 'workspace_members_except_actor';
    when 'conflict.resolved' then
      v_category := 'operations'; v_severity := 'info'; v_policy := 'workspace_members_except_actor';
    when 'observability.alert_opened' then
      v_category := 'operations'; v_severity := 'critical'; v_policy := 'workspace_admins_except_actor'; v_suppress_self := false;
    when 'observability.alert_resolved' then
      v_category := 'operations'; v_severity := 'success'; v_policy := 'workspace_admins_except_actor'; v_suppress_self := false;
    else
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
  v_error_code := nullif(btrim(new.metadata->>'errorCode'), '');
  v_component := nullif(btrim(new.metadata->>'component'), '');
  v_device_name := nullif(btrim(new.metadata->>'deviceName'), '');

  v_meta := jsonb_strip_nulls(jsonb_build_object(
    'workspaceName', left(v_ws_name, 120),
    'workspaceSlug', case when v_ws_slug is not null then left(v_ws_slug, 64) else null end,
    'projectName', case when v_proj_name is not null then left(v_proj_name, 120) else null end,
    'projectSlug', case when v_proj_slug is not null then left(v_proj_slug, 64) else null end,
    'role', case when v_role is not null then left(v_role, 32) else null end,
    'toRole', case when v_to_role is not null then left(v_to_role, 32) else null end,
    'errorCode', case when v_error_code is not null then left(v_error_code, 64) else null end,
    'component', case when v_component is not null then left(v_component, 64) else null end,
    'deviceName', case when v_device_name is not null then left(v_device_name, 80) else null end
  ));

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
    when 'protocol.version_incompatible' then
      v_title := left('Incompatible protocol version', 160);
      v_message := left('Client and server protocol versions do not overlap' || case when v_error_code is not null then ' (' || v_error_code || ').' else '.' end, 400);
    when 'protocol.fingerprint_mismatch' then
      v_title := left('Operation fingerprint mismatch', 160);
      v_message := left('Authoritative fingerprint verification failed' || case when v_error_code is not null then ' (' || v_error_code || ').' else '.' end, 400);
    when 'storage.initialization_failed' then
      v_title := left('Local database unavailable', 160);
      v_message := left('Browser SQLite failed to initialize' || case when v_error_code is not null then ' (' || v_error_code || ').' else '.' end, 400);
    when 'storage.pool_exhausted' then
      v_title := left('OPFS file pool exhausted', 160);
      v_message := left('Local SQLite file-handle pool reached capacity. Existing data was preserved.', 400);
    when 'storage.recovery_completed' then
      v_title := left('Local database recovered', 160);
      v_message := left('Browser SQLite reopened and passed initialization checks.', 400);
    when 'sync.push_failed' then
      v_title := left('Synchronization push failed', 160);
      v_message := left('Push synchronization failed for ' || coalesce(v_device_name, 'a replica') || case when v_error_code is not null then ' (' || v_error_code || ').' else '.' end, 400);
    when 'sync.outcome_unknown' then
      v_title := left('Unknown synchronization outcome', 160);
      v_message := left('Acknowledgement was lost for ' || coalesce(v_device_name, 'a replica') || '. Reconcile receipt before retrying.', 400);
    when 'sync.recovered' then
      v_title := left('Synchronization restored', 160);
      v_message := left(coalesce(v_device_name, 'Replica') || ' resumed normal synchronization.', 400);
    when 'conflict.resolution_required' then
      v_title := left('Conflict requires resolution', 160);
      v_message := left('Concurrent edits in ' || coalesce(v_proj_name, v_ws_name) || ' require manual review.', 400);
    when 'conflict.resolved' then
      v_title := left('Conflict resolved', 160);
      v_message := left(v_actor_name || ' resolved a conflict in ' || coalesce(v_proj_name, v_ws_name) || '.', 400);
    when 'observability.alert_opened' then
      v_title := left('Alert firing: ' || coalesce(v_component, 'System'), 160);
      v_message := left('An operational alert opened in ' || coalesce(v_proj_name, v_ws_name) || '.', 400);
    when 'observability.alert_resolved' then
      v_title := left('Alert resolved: ' || coalesce(v_component, 'System'), 160);
      v_message := left('The underlying condition recovered in ' || coalesce(v_proj_name, v_ws_name) || '.', 400);
  end case;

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
  elsif v_policy = 'affected_user_only' then
    if new.actor_id is not null then
      v_recipients := array[new.actor_id];
    end if;
  end if;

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
