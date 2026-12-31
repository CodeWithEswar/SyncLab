-- SyncLab — Atomic Governance Audit Triggers for Projects & Workspaces
--
-- Why:
--   Previously, `workspace.created` was inserted inside `create_workspace_tx()`,
--   while `project.*` and `workspace.updated/archived/restored` relied on the
--   optional privileged API client (`SUPABASE_SECRET_KEY`). When the secret key
--   was absent, those mutations succeeded without recording audit events.
--
-- Security:
--   - Trigger functions live in `private` with `security definer` and locked
--     `set search_path = ''`.
--   - Direct EXECUTE is revoked from `public`, `anon`, and `authenticated`.
--   - `workspace_audit_events` remains strictly read-only to clients via RLS.
--   - Stores only minimal non-sensitive metadata (`name`, `slug`).
--   - Handles cascading workspace deletion safely by checking workspace existence.

create or replace function private.record_project_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_action text;
  v_workspace_id uuid;
  v_resource_id uuid;
  v_metadata jsonb;
begin
  if tg_op = 'INSERT' then
    v_action := 'project.created';
    v_workspace_id := new.workspace_id;
    v_resource_id := new.id;
    v_metadata := jsonb_build_object('name', new.name, 'slug', new.slug);
  elsif tg_op = 'UPDATE' then
    if old.name is not distinct from new.name
      and old.description is not distinct from new.description
      and old.status is not distinct from new.status
    then
      return new;
    end if;
    if old.status is distinct from new.status then
      v_action := case when new.status = 'archived' then 'project.archived' else 'project.restored' end;
    else
      v_action := 'project.updated';
    end if;
    v_workspace_id := new.workspace_id;
    v_resource_id := new.id;
    v_metadata := jsonb_build_object('name', new.name, 'slug', new.slug);
  elsif tg_op = 'DELETE' then
    if not exists (select 1 from public.workspaces where id = old.workspace_id) then
      return old;
    end if;
    v_action := 'project.deleted';
    v_workspace_id := old.workspace_id;
    v_resource_id := old.id;
    v_metadata := jsonb_build_object('name', old.name, 'slug', old.slug);
  else
    return null;
  end if;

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
    v_workspace_id,
    coalesce(v_actor, case when tg_op = 'INSERT' then new.created_by else null end),
    v_action,
    'project',
    v_resource_id,
    'success',
    v_metadata,
    'db-trigger'
  );

  return coalesce(new, old);
end;
$$;

revoke all on function private.record_project_audit() from public, anon, authenticated;

drop trigger if exists trg_projects_audit on public.projects;
create trigger trg_projects_audit
  after insert or update or delete on public.projects
  for each row
  execute function private.record_project_audit();

create or replace function private.record_workspace_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_action text;
begin
  if old.name is not distinct from new.name
    and old.description is not distinct from new.description
    and old.status is not distinct from new.status
  then
    return new;
  end if;

  if old.status is distinct from new.status then
    v_action := case when new.status = 'archived' then 'workspace.archived' else 'workspace.restored' end;
  else
    v_action := 'workspace.updated';
  end if;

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
    new.id,
    v_actor,
    v_action,
    'workspace',
    new.id,
    'success',
    jsonb_build_object('name', new.name, 'slug', new.slug),
    'db-trigger'
  );

  return new;
end;
$$;

revoke all on function private.record_workspace_audit() from public, anon, authenticated;

drop trigger if exists trg_workspaces_audit on public.workspaces;
create trigger trg_workspaces_audit
  after update on public.workspaces
  for each row
  execute function private.record_workspace_audit();
