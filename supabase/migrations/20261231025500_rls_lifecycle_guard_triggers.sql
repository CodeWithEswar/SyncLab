-- SyncLab — PostgreSQL Lifecycle Authorization Guards for Workspaces & Projects
--
-- Closes RBAC-002, RBAC-003, and RBAC-004 so direct PostgREST/Supabase updates
-- enforce the exact same lifecycle rules as Fastify:
--   - Only workspace `owner` may change `public.workspaces.status` or `archived_at`.
--   - Archived workspaces block edits to `name`, `description`, and `avatar_config`.
--   - Only workspace `owner` or `admin` may change `public.projects.status` or `archived_at`.
--   - Archived workspaces block project INSERT/UPDATE; archived projects block edits.
--
-- Security:
--   - Functions live in `private` with `security definer` and locked `search_path = ''`.
--   - Execute is revoked from `public`, `anon`, and `authenticated`.
--   - Guards apply whenever `(select auth.uid()) is not null` (authenticated JWT requests),
--     leaving privileged server/migration maintenance paths intact.

create or replace function private.guard_workspace_lifecycle_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.workspace_role;
  v_lifecycle_changed boolean;
begin
  if v_actor is null then
    return new;
  end if;

  v_role := private.workspace_role_of(new.id, v_actor);
  v_lifecycle_changed :=
    old.status is distinct from new.status
    or old.archived_at is distinct from new.archived_at;

  if v_lifecycle_changed then
    if v_role is distinct from 'owner' then
      raise exception 'ONLY_OWNER_CAN_CHANGE_WORKSPACE_LIFECYCLE' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.status <> 'active' then
    raise exception 'WORKSPACE_ARCHIVED_READ_ONLY' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_workspace_lifecycle_update() from public, anon, authenticated;

drop trigger if exists trg_workspaces_lifecycle_guard on public.workspaces;
create trigger trg_workspaces_lifecycle_guard
  before update on public.workspaces
  for each row
  execute function private.guard_workspace_lifecycle_update();

create or replace function private.guard_project_lifecycle_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.workspace_role;
  v_ws_status public.workspace_status;
  v_lifecycle_changed boolean;
begin
  if v_actor is null then
    return new;
  end if;

  select w.status into v_ws_status
  from public.workspaces w
  where w.id = new.workspace_id;

  if v_ws_status is distinct from 'active' then
    raise exception 'WORKSPACE_ARCHIVED_READ_ONLY' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    return new;
  end if;

  -- Prevent reassigning a project across tenant workspaces directly.
  if old.workspace_id is distinct from new.workspace_id then
    raise exception 'PROJECT_WORKSPACE_IMMUTABLE' using errcode = '42501';
  end if;

  v_role := private.workspace_role_of(new.workspace_id, v_actor);
  v_lifecycle_changed :=
    old.status is distinct from new.status
    or old.archived_at is distinct from new.archived_at;

  if v_lifecycle_changed then
    if v_role is null or v_role not in ('owner', 'admin') then
      raise exception 'ONLY_OWNER_OR_ADMIN_CAN_CHANGE_PROJECT_LIFECYCLE' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.status <> 'active' then
    raise exception 'PROJECT_ARCHIVED_READ_ONLY' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_project_lifecycle_write() from public, anon, authenticated;

drop trigger if exists trg_projects_lifecycle_guard on public.projects;
create trigger trg_projects_lifecycle_guard
  before insert or update on public.projects
  for each row
  execute function private.guard_project_lifecycle_write();
