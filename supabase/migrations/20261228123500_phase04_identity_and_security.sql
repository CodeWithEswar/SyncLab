-- SyncLab Phase 04 — Identity, Profiles, Preferences & Security Events
-- Enforces strict least privilege, RLS (TO authenticated + auth.uid()),
-- immutable identity columns, and private-schema SECURITY DEFINER trigger.
--
-- Security notes:
--   - Never uses deprecated `auth.role()`.
--   - Never reads user-editable `user_metadata` for authorization decisions.
--   - Never exposes private helper functions in `public`.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. public.profiles
-- Minimal authoritative user profile keyed directly to auth.users(id).
-- Does not store passwords, OAuth tokens, or redundant email addresses.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
    constraint profiles_display_name_length check (char_length(btrim(display_name)) between 1 and 80),
  avatar_url text
    constraint profiles_avatar_url_format check (
      avatar_url is null
      or (char_length(avatar_url) <= 512 and avatar_url ~* '^https://')
    ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant insert (id, display_name, avatar_url) on table public.profiles to authenticated;
grant update (display_name, avatar_url) on table public.profiles to authenticated;

create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Enforce immutable identity/timestamp columns and refresh updated_at.
create or replace function private.protect_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id then
    raise exception 'profile id is immutable';
  end if;
  if new.created_at <> old.created_at then
    raise exception 'profile created_at is immutable';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.protect_profile_columns() from public, anon, authenticated;

drop trigger if exists trg_profiles_protect_columns on public.profiles;
create trigger trg_profiles_protect_columns
  before update on public.profiles
  for each row
  execute function private.protect_profile_columns();

-- ---------------------------------------------------------------------------
-- 2. public.user_preferences
-- Non-sensitive account-scoped preferences (optional server mirror).
-- ---------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'dark'
    constraint user_preferences_theme_valid check (theme in ('dark', 'light', 'system')),
  reduced_motion boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;

revoke all on table public.user_preferences from public, anon, authenticated;
grant select on table public.user_preferences to authenticated;
grant insert (user_id, theme, reduced_motion) on table public.user_preferences to authenticated;
grant update (theme, reduced_motion) on table public.user_preferences to authenticated;

create policy "user_preferences_select_own"
  on public.user_preferences
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_preferences_insert_own"
  on public.user_preferences
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "user_preferences_update_own"
  on public.user_preferences
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 3. public.security_events
-- Application-observed security audit log (strictly minimal metadata).
-- Written exclusively by server-side privileged role; never writable by clients.
-- Retention target: 90 days (automated cleanup job deferred to ops phase).
-- ---------------------------------------------------------------------------
create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null
    constraint security_events_type_length check (char_length(event_type) between 1 and 80),
  actor_id uuid references auth.users (id) on delete set null,
  request_id text not null
    constraint security_events_request_id_length check (char_length(request_id) between 1 and 128),
  outcome text not null
    constraint security_events_outcome_valid check (outcome in ('success', 'denied', 'failure')),
  resource_type text
    constraint security_events_resource_type_length check (
      resource_type is null or char_length(resource_type) between 1 and 40
    ),
  resource_id text
    constraint security_events_resource_id_length check (
      resource_id is null or char_length(resource_id) between 1 and 128
    ),
  occurred_at timestamptz not null default now()
);

create index if not exists idx_security_events_actor_occurred
  on public.security_events (actor_id, occurred_at desc);

alter table public.security_events enable row level security;

revoke all on table public.security_events from public, anon, authenticated;
grant select on table public.security_events to authenticated;

-- Users may only inspect events where they are explicitly the actor.
-- No INSERT/UPDATE/DELETE policies exist for anon or authenticated roles.
create policy "security_events_select_own"
  on public.security_events
  for select
  to authenticated
  using ((select auth.uid()) = actor_id);

-- ---------------------------------------------------------------------------
-- 4. Idempotent profile provisioning trigger on auth.users creation
-- Placed in private schema with locked search_path and revoked execute.
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_name text;
  safe_name text;
  raw_avatar text;
  safe_avatar text;
begin
  raw_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    'SyncLab User'
  );
  safe_name := left(raw_name, 80);

  raw_avatar := nullif(btrim(new.raw_user_meta_data ->> 'avatar_url'), '');
  if raw_avatar is not null and char_length(raw_avatar) <= 512 and raw_avatar ~* '^https://' then
    safe_avatar := raw_avatar;
  else
    safe_avatar := null;
  end if;

  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, safe_name, safe_avatar)
  on conflict (id) do nothing;

  return new;
exception
  when others then
    -- Do not block auth.users creation on optional profile metadata anomalies;
    -- idempotent server-side provisioning recovers on first /v1/me request.
    return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_user();
