-- SyncLab — Centralized Notification Engine, Persistence, RLS & Realtime
--
-- Creates:
--   1. `public.notifications` — recipient-owned in-app notifications with
--      independent `read_at`, `saved_at`, and `done_at` dimensions, idempotent
--      `unique (recipient_user_id, dedup_key)`, strict column-level UPDATE grants,
--      and zero client INSERT/DELETE access.
--   2. `public.notification_preferences` — per-user category preferences
--      (`permissions` security category is always mandatory and non-suppressible).
--   3. `private.dispatch_audit_notification()` — authoritative AFTER INSERT trigger
--      on `public.workspace_audit_events` implementing centralized policy routing,
--      self-suppression, preference checks, safe metadata snapshots (no emails,
--      tokens, or secrets), and idempotent persistence.
--   4. Adds `public.notifications` to `supabase_realtime` publication (protected
--      strictly by recipient-scoped RLS).

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  source_event_id uuid references public.workspace_audit_events(id) on delete set null,
  event_type text not null,
  category text not null check (category in ('workspace', 'project', 'membership', 'invitation', 'permissions')),
  severity text not null default 'info' check (severity in ('info', 'success', 'attention', 'warning', 'critical')),
  workspace_id uuid references public.workspaces(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  actor_id uuid,
  title text not null check (char_length(title) between 1 and 160),
  message text not null check (char_length(message) between 1 and 400),
  resource_type text not null,
  resource_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  dedup_key text not null,
  read_at timestamptz,
  saved_at timestamptz,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_recipient_dedup_unique unique (recipient_user_id, dedup_key)
);

-- Indexes tuned to actual inbox, count, filter, saved, done, and cursor queries.
create index if not exists notifications_recipient_created_idx
  on public.notifications (recipient_user_id, created_at desc, id desc);

create index if not exists notifications_recipient_unread_idx
  on public.notifications (recipient_user_id)
  where read_at is null and done_at is null;

create index if not exists notifications_recipient_saved_idx
  on public.notifications (recipient_user_id, saved_at desc, id desc)
  where saved_at is not null;

create index if not exists notifications_recipient_done_idx
  on public.notifications (recipient_user_id, done_at desc, id desc)
  where done_at is not null;

create index if not exists notifications_recipient_workspace_idx
  on public.notifications (recipient_user_id, workspace_id, created_at desc)
  where workspace_id is not null;

create index if not exists notifications_recipient_category_idx
  on public.notifications (recipient_user_id, category, created_at desc);

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled_categories jsonb not null default '{"workspace":true,"project":true,"membership":true,"invitation":true,"permissions":true}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Strict Row Level Security & Least-Privilege Column Grants
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;

revoke all on table public.notifications from public, anon, authenticated;
grant select on table public.notifications to authenticated;
grant update (read_at, saved_at, done_at) on table public.notifications to authenticated;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own
  on public.notifications
  for select
  to authenticated
  using (recipient_user_id = (select auth.uid()));

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own
  on public.notifications
  for update
  to authenticated
  using (recipient_user_id = (select auth.uid()))
  with check (recipient_user_id = (select auth.uid()));

revoke all on table public.notification_preferences from public, anon, authenticated;
grant select, insert, update (enabled_categories, updated_at) on table public.notification_preferences to authenticated;

drop policy if exists notification_preferences_select_own on public.notification_preferences;
create policy notification_preferences_select_own
  on public.notification_preferences
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notification_preferences_insert_own on public.notification_preferences;
create policy notification_preferences_insert_own
  on public.notification_preferences
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists notification_preferences_update_own on public.notification_preferences;
create policy notification_preferences_update_own
  on public.notification_preferences
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Centralized authoritative notification dispatcher triggered by confirmed audit events.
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

drop trigger if exists trg_audit_events_dispatch_notification on public.workspace_audit_events;
create trigger trg_audit_events_dispatch_notification
  after insert on public.workspace_audit_events
  for each row
  execute function private.dispatch_audit_notification();

-- Enable RLS-protected Realtime delivery for per-recipient notifications.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'notifications'
     ) then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end $$;
