-- SyncLab Phase 05 — Multi-Tenant Workspaces, Projects, Membership,
-- Invitations, Ownership Invariants & Governance Audit Events
--
-- Security & correctness notes:
--   - Uses `TO authenticated` + private non-recursive helper functions.
--   - Never uses deprecated `auth.role()` or user-editable `user_metadata`.
--   - Enforces at most ONE active owner per workspace via partial unique index.
--   - Stores SHA-256 hash of invitation tokens ONLY (never raw tokens).
--   - Atomic RPCs lock rows FOR UPDATE to prevent TOCTOU/concurrency races.

do $$ begin
  create type public.workspace_type as enum ('personal', 'team');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.workspace_status as enum ('active', 'archived', 'pending_deletion');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.workspace_role as enum ('owner', 'admin', 'editor', 'viewer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.membership_status as enum ('active', 'removed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.invitation_status as enum ('pending', 'accepted', 'revoked', 'expired');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.project_status as enum ('active', 'archived');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 1. Core Tenant Tables
-- ---------------------------------------------------------------------------
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint workspaces_name_len check (char_length(btrim(name)) between 1 and 80),
  slug text not null unique
    constraint workspaces_slug_format check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$'),
  description text
    constraint workspaces_desc_len check (description is null or char_length(description) <= 400),
  type public.workspace_type not null default 'team',
  status public.workspace_status not null default 'active',
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz null
);

-- At most one personal workspace per creator.
create unique index if not exists idx_workspaces_single_personal
  on public.workspaces (created_by)
  where type = 'personal' and status <> 'pending_deletion';

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.workspace_role not null,
  status public.membership_status not null default 'active',
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- Ownership invariant: at most ONE active owner per workspace.
create unique index if not exists idx_workspace_single_active_owner
  on public.workspace_members (workspace_id)
  where role = 'owner' and status = 'active';

create index if not exists idx_workspace_members_user_active
  on public.workspace_members (user_id, workspace_id)
  where status = 'active';

create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email_normalized text not null
    constraint invitations_email_len check (char_length(email_normalized) between 3 and 254),
  role public.workspace_role not null
    constraint invitations_no_owner check (role <> 'owner'),
  token_hash text not null unique
    constraint invitations_token_hash_len check (char_length(token_hash) = 64),
  invited_by uuid not null references auth.users (id) on delete restrict,
  status public.invitation_status not null default 'pending',
  expires_at timestamptz not null,
  accepted_by uuid null references auth.users (id) on delete set null,
  accepted_at timestamptz null,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_invitations_unique_pending
  on public.workspace_invitations (workspace_id, email_normalized)
  where status = 'pending';

create index if not exists idx_invitations_workspace_status
  on public.workspace_invitations (workspace_id, status, expires_at);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null
    constraint projects_name_len check (char_length(btrim(name)) between 1 and 80),
  slug text not null
    constraint projects_slug_format check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$'),
  description text
    constraint projects_desc_len check (description is null or char_length(description) <= 400),
  status public.project_status not null default 'active',
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz null,
  unique (workspace_id, slug)
);

create index if not exists idx_projects_workspace_status
  on public.projects (workspace_id, status, updated_at desc);

create table if not exists public.workspace_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1 check (schema_version >= 1),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_audit_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id uuid null references auth.users (id) on delete set null,
  action text not null
    constraint ws_audit_action_len check (char_length(action) between 1 and 80),
  resource_type text not null
    constraint ws_audit_resource_type_len check (char_length(resource_type) between 1 and 40),
  resource_id uuid null,
  outcome text not null
    constraint ws_audit_outcome_valid check (outcome in ('success', 'denied', 'failure')),
  metadata jsonb not null default '{}'::jsonb,
  request_id text not null
    constraint ws_audit_req_id_len check (char_length(request_id) between 1 and 128),
  created_at timestamptz not null default now()
);

create index if not exists idx_ws_audit_workspace_created
  on public.workspace_audit_events (workspace_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. Private Non-Recursive Membership Helpers
-- ---------------------------------------------------------------------------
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
    and wm.status = 'active'
  limit 1;
$$;

revoke execute on function private.workspace_role_of(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Enable RLS & Explicit Least-Privilege Grants
-- ---------------------------------------------------------------------------
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.projects enable row level security;
alter table public.workspace_settings enable row level security;
alter table public.workspace_audit_events enable row level security;

revoke all on public.workspaces, public.workspace_members, public.workspace_invitations,
  public.projects, public.workspace_settings, public.workspace_audit_events
  from public, anon, authenticated;

grant select on public.workspaces, public.workspace_members, public.workspace_invitations,
  public.projects, public.workspace_settings, public.workspace_audit_events
  to authenticated;

grant update (name, description, status, archived_at, updated_at) on public.workspaces to authenticated;
grant insert (workspace_id, name, slug, description, created_by) on public.projects to authenticated;
grant update (name, description, status, archived_at, updated_at) on public.projects to authenticated;
grant delete on public.projects to authenticated;
grant update (settings, schema_version, updated_at) on public.workspace_settings to authenticated;

-- Workspaces policies
create policy "workspaces_select_member" on public.workspaces
  for select to authenticated
  using (private.workspace_role_of(id, (select auth.uid())) is not null);

create policy "workspaces_update_admin_owner" on public.workspaces
  for update to authenticated
  using (private.workspace_role_of(id, (select auth.uid())) in ('owner', 'admin'))
  with check (private.workspace_role_of(id, (select auth.uid())) in ('owner', 'admin'));

-- Members policies (mutations happen through protected server/RPC paths only)
create policy "workspace_members_select_member" on public.workspace_members
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

-- Invitations policies (admins/owners only; token_hash excluded at API layer)
create policy "invitations_select_admin_owner" on public.workspace_invitations
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'));

-- Projects policies
create policy "projects_select_member" on public.projects
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "projects_insert_editor_plus" on public.projects
  for insert to authenticated
  with check (
    private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor')
    and created_by = (select auth.uid())
  );

create policy "projects_update_editor_plus" on public.projects
  for update to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'))
  with check (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'));

create policy "projects_delete_admin_owner" on public.projects
  for delete to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'));

-- Settings policies
create policy "workspace_settings_select_member" on public.workspace_settings
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "workspace_settings_update_admin_owner" on public.workspace_settings
  for update to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'))
  with check (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'));

-- Audit events policies (read-only for owner/admin; zero client writes)
create policy "workspace_audit_select_admin_owner" on public.workspace_audit_events
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'));

-- Restricted member-directory view (no private email exposure, security_invoker = true)
create or replace view public.workspace_member_directory
  with (security_invoker = true)
as
  select
    wm.workspace_id,
    wm.user_id,
    wm.role,
    wm.status,
    wm.joined_at,
    wm.updated_at,
    coalesce(p.display_name, 'SyncLab User') as display_name,
    p.avatar_url
  from public.workspace_members wm
  left join public.profiles p on p.id = wm.user_id;

grant select on public.workspace_member_directory to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Transactional Governance RPCs (locked, search_path locked, auth.uid() checked)
-- ---------------------------------------------------------------------------
create or replace function public.create_workspace_tx(
  p_name text,
  p_slug text,
  p_description text default null,
  p_type public.workspace_type default 'team',
  p_request_id text default 'rpc-create-workspace'
)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_ws public.workspaces;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  insert into public.workspaces (name, slug, description, type, created_by)
  values (btrim(p_name), lower(btrim(p_slug)), p_description, p_type, v_actor)
  returning * into v_ws;

  insert into public.workspace_members (workspace_id, user_id, role, status)
  values (v_ws.id, v_actor, 'owner', 'active');

  insert into public.workspace_settings (workspace_id, settings, schema_version)
  values (v_ws.id, '{}'::jsonb, 1);

  insert into public.workspace_audit_events (workspace_id, actor_id, action, resource_type, resource_id, outcome, request_id)
  values (v_ws.id, v_actor, 'workspace.created', 'workspace', v_ws.id, 'success', left(p_request_id, 128));

  return v_ws;
end;
$$;

revoke all on function public.create_workspace_tx(text, text, text, public.workspace_type, text) from public, anon;
grant execute on function public.create_workspace_tx(text, text, text, public.workspace_type, text) to authenticated;

create or replace function public.transfer_workspace_ownership_tx(
  p_workspace_id uuid,
  p_target_user_id uuid,
  p_request_id text default 'rpc-transfer-ownership'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_ws public.workspaces;
  v_actor_role public.workspace_role;
  v_target public.workspace_members;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;
  if p_target_user_id = v_actor then
    raise exception 'INVALID_TARGET' using errcode = '22023';
  end if;

  select * into v_ws from public.workspaces where id = p_workspace_id for update;
  if not found then
    raise exception 'WORKSPACE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_ws.type = 'personal' then
    raise exception 'PERSONAL_WORKSPACE_RESTRICTED' using errcode = '42501';
  end if;
  if v_ws.status <> 'active' then
    raise exception 'WORKSPACE_ARCHIVED' using errcode = '55000';
  end if;

  select role into v_actor_role from public.workspace_members
  where workspace_id = p_workspace_id and user_id = v_actor and status = 'active'
  for update;
  if v_actor_role is distinct from 'owner' then
    raise exception 'WORKSPACE_ACCESS_DENIED' using errcode = '42501';
  end if;

  select * into v_target from public.workspace_members
  where workspace_id = p_workspace_id and user_id = p_target_user_id and status = 'active'
  for update;
  if not found then
    raise exception 'MEMBER_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Demote current owner first to uphold unique single active owner index.
  update public.workspace_members
  set role = 'admin', updated_at = now()
  where workspace_id = p_workspace_id and user_id = v_actor;

  update public.workspace_members
  set role = 'owner', updated_at = now()
  where workspace_id = p_workspace_id and user_id = p_target_user_id;

  insert into public.workspace_audit_events (workspace_id, actor_id, action, resource_type, resource_id, outcome, metadata, request_id)
  values (
    p_workspace_id,
    v_actor,
    'ownership.transferred',
    'member',
    p_target_user_id,
    'success',
    jsonb_build_object('previous_owner_new_role', 'admin'),
    left(p_request_id, 128)
  );
end;
$$;

revoke all on function public.transfer_workspace_ownership_tx(uuid, uuid, text) from public, anon;
grant execute on function public.transfer_workspace_ownership_tx(uuid, uuid, text) to authenticated;

create or replace function public.accept_workspace_invitation_tx(
  p_token_hash text,
  p_verified_email text,
  p_request_id text default 'rpc-accept-invitation'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_inv public.workspace_invitations;
  v_ws public.workspaces;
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

  select * into v_ws from public.workspaces where id = v_inv.workspace_id for update;
  if v_ws.status <> 'active' or v_ws.type = 'personal' then
    raise exception 'WORKSPACE_ARCHIVED' using errcode = '55000';
  end if;

  -- Prevent silently elevating an existing active member.
  if exists (
    select 1 from public.workspace_members
    where workspace_id = v_inv.workspace_id and user_id = v_actor and status = 'active'
  ) then
    raise exception 'MEMBERSHIP_ALREADY_EXISTS' using errcode = '23505';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role, status)
  values (v_inv.workspace_id, v_actor, v_inv.role, 'active')
  on conflict (workspace_id, user_id) do update
    set role = excluded.role, status = 'active', updated_at = now();

  update public.workspace_invitations
  set status = 'accepted', accepted_by = v_actor, accepted_at = now()
  where id = v_inv.id;

  insert into public.workspace_audit_events (workspace_id, actor_id, action, resource_type, resource_id, outcome, request_id)
  values (v_inv.workspace_id, v_actor, 'invitation.accepted', 'invitation', v_inv.id, 'success', left(p_request_id, 128));

  return v_inv.workspace_id;
end;
$$;

revoke all on function public.accept_workspace_invitation_tx(text, text, text) from public, anon;
grant execute on function public.accept_workspace_invitation_tx(text, text, text) to authenticated;
