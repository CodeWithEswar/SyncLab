-- SyncLab Phase 06 — Rollback-Safe RLS & Tenant Isolation Verification
-- Run ONLY against a designated local/staging PostgreSQL database (DB-020).

begin;

do $$
declare
  v_user_a uuid := '00000000-0000-4000-8000-000000000cc1';
  v_user_b uuid := '00000000-0000-4000-8000-000000000dd2';
  v_ws_a uuid;
  v_ws_b uuid;
  v_proj_a uuid;
  v_proj_b uuid;
  v_col_b uuid;
  v_count integer;
  v_denied boolean;
begin
  insert into auth.users (id, email) values (v_user_a, 'rls-a@example.test') on conflict (id) do nothing;
  insert into auth.users (id, email) values (v_user_b, 'rls-b@example.test') on conflict (id) do nothing;

  insert into public.workspaces (name, slug, type, created_by)
    values ('RLS Tenant A', 'rls-tenant-a-p6', 'team', v_user_a) returning id into v_ws_a;
  insert into public.workspaces (name, slug, type, created_by)
    values ('RLS Tenant B', 'rls-tenant-b-p6', 'team', v_user_b) returning id into v_ws_b;

  insert into public.workspace_members (workspace_id, user_id, role, status)
    values (v_ws_a, v_user_a, 'owner', 'active'), (v_ws_b, v_user_b, 'owner', 'active');

  insert into public.projects (workspace_id, name, slug, created_by)
    values (v_ws_a, 'Proj A', 'proj-a', v_user_a) returning id into v_proj_a;
  insert into public.projects (workspace_id, name, slug, created_by)
    values (v_ws_b, 'Proj B', 'proj-b', v_user_b) returning id into v_proj_b;

  insert into public.collections (workspace_id, project_id, name, slug, created_by)
    values (v_ws_b, v_proj_b, 'Private B', 'private-b', v_user_b) returning id into v_col_b;

  insert into public.records (workspace_id, project_id, collection_id, payload, revision)
    values (v_ws_b, v_proj_b, v_col_b, '{"secret":true}'::jsonb, 1);

  -- Simulate authenticated User A
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_count from public.collections where workspace_id = v_ws_b;
  if v_count <> 0 then
    raise exception 'FAIL: User A read Tenant B collections';
  end if;

  select count(*) into v_count from public.records where workspace_id = v_ws_b;
  if v_count <> 0 then
    raise exception 'FAIL: User A read Tenant B records';
  end if;

  -- Direct client access to internal idempotency_keys MUST be denied
  v_denied := false;
  begin
    perform 1 from public.idempotency_keys;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  if not v_denied then
    raise exception 'FAIL: authenticated role could read internal idempotency_keys';
  end if;

  -- Direct client write to change_log MUST be denied
  v_denied := false;
  begin
    insert into public.change_log (workspace_id, project_id, sequence, collection_id, record_id, change_type, record_revision)
      values (v_ws_a, v_proj_a, 1, v_col_b, gen_random_uuid(), 'insert', 1);
  exception when insufficient_privilege then
    v_denied := true;
  end;
  if not v_denied then
    raise exception 'FAIL: authenticated role could write change_log directly';
  end if;

  -- Direct client write to records MUST be denied (reserved for sync mutation protocol)
  v_denied := false;
  begin
    insert into public.records (workspace_id, project_id, collection_id, payload)
      values (v_ws_a, v_proj_a, v_col_b, '{}'::jsonb);
  exception when insufficient_privilege then
    v_denied := true;
  end;
  if not v_denied then
    raise exception 'FAIL: authenticated role could write records directly';
  end if;

  raise notice 'PASS: Phase 06 RLS tenant isolation and internal table write denial verified.';
end $$;

rollback;
