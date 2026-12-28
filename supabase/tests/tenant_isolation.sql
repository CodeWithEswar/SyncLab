-- SyncLab Phase 05 — Multi-Tenant Isolation & Ownership Invariant Tests
-- Run ONLY against a local or dedicated test database inside BEGIN ... ROLLBACK.

begin;

-- Ensure RLS is enabled on all 6 Phase 05 tables.
do $$
declare
  tbl text;
  enabled boolean;
begin
  foreach tbl in array array[
    'workspaces', 'workspace_members', 'workspace_invitations',
    'projects', 'workspace_settings', 'workspace_audit_events'
  ] loop
    select relrowsecurity into enabled
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = tbl;
    if enabled is distinct from true then
      raise exception 'RLS NOT enabled on public.%', tbl;
    end if;
  end loop;
end;
$$;

-- Two isolated users
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ws-a@example.test', '{"full_name":"Alice WS"}', now(), now()),
  ('00000000-0000-0000-0000-0000000001b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ws-b@example.test', '{"full_name":"Bob WS"}', now(), now());

-- Alice creates Workspace A
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000001a1","role":"authenticated"}';
select public.create_workspace_tx('Workspace A', 'workspace-a', 'Alice workspace', 'team', 'test-req-1');

-- Bob creates Workspace B
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000001b2","role":"authenticated"}';
select public.create_workspace_tx('Workspace B', 'workspace-b', 'Bob workspace', 'team', 'test-req-2');

-- Bob must NOT see Workspace A
do $$
declare
  cnt integer;
begin
  select count(*) into cnt from public.workspaces where slug = 'workspace-a';
  if cnt <> 0 then
    raise exception 'Tenant leak: Bob saw Workspace A!';
  end if;
end;
$$;

-- Client must NOT insert directly into workspace_audit_events
do $$
declare
  ws_b uuid;
begin
  select id into ws_b from public.workspaces where slug = 'workspace-b';
  insert into public.workspace_audit_events (workspace_id, actor_id, action, resource_type, outcome, request_id)
  values (ws_b, '00000000-0000-0000-0000-0000000001b2', 'forged', 'workspace', 'success', 'req-forged');
  raise exception 'Client unexpectedly wrote to workspace_audit_events';
exception when insufficient_privilege then null;
end;
$$;

rollback;
