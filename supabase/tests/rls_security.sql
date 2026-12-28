-- SyncLab Phase 04 — RLS & Database Security Verification Suite
-- Run against a LOCAL or DEDICATED TEST Supabase Postgres instance only.
-- NEVER execute against production.
--
-- Usage (with Supabase CLI local stack running):
--   supabase db reset --local
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls_security.sql

begin;

-- Verify RLS is enabled on all exposed Phase 04 tables.
do $$
declare
  tbl text;
  enabled boolean;
begin
  foreach tbl in array array['profiles', 'user_preferences', 'security_events'] loop
    select relrowsecurity into enabled
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = tbl;

    if enabled is distinct from true then
      raise exception 'RLS is NOT enabled on public.%', tbl;
    end if;
  end loop;
end;
$$;

-- Provision two isolated test users in auth.users.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@example.test', '{"full_name":"Alice Test"}', now(), now()),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-b@example.test', '{"full_name":"Bob Test"}', now(), now());

-- Confirm idempotent trigger provisioned profiles.
do $$
declare
  cnt integer;
begin
  select count(*) into cnt from public.profiles
  where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2');
  if cnt <> 2 then
    raise exception 'Expected 2 auto-provisioned profiles, got %', cnt;
  end if;
end;
$$;

-- Test 1: Anonymous role cannot read profiles.
set local role anon;
do $$
begin
  perform 1 from public.profiles;
  raise exception 'anon unexpectedly succeeded reading public.profiles';
exception
  when insufficient_privilege then null;
end;
$$;
reset role;

-- Test 2: Authenticated User A sees ONLY their own profile.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
do $$
declare
  visible integer;
  other_updated integer;
begin
  select count(*) into visible from public.profiles;
  if visible <> 1 then
    raise exception 'User A expected to see 1 profile, saw %', visible;
  end if;

  update public.profiles set display_name = 'Tampered' where id = '00000000-0000-0000-0000-0000000000b2';
  get diagnostics other_updated = row_count;
  if other_updated <> 0 then
    raise exception 'User A updated User B profile!';
  end if;
end;
$$;

-- Test 3: Authenticated user cannot insert into security_events.
do $$
begin
  insert into public.security_events (event_type, actor_id, request_id, outcome)
  values ('forged', '00000000-0000-0000-0000-0000000000a1', 'req-forged', 'success');
  raise exception 'authenticated unexpectedly inserted into public.security_events';
exception
  when insufficient_privilege then null;
end;
$$;

rollback;
