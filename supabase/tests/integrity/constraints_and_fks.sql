-- SyncLab Phase 06 — Rollback-Safe Database Integrity & Composite FK Verification
-- Run ONLY against a designated local/staging PostgreSQL database — never production (DB-020).
-- Every assertion runs inside a rolled-back transaction so zero synthetic rows persist.

begin;

do $$
declare
  v_user_a uuid := '00000000-0000-4000-8000-000000000aa1';
  v_user_b uuid := '00000000-0000-4000-8000-000000000bb2';
  v_ws_a uuid;
  v_ws_b uuid;
  v_proj_a uuid;
  v_proj_b uuid;
  v_col_a uuid;
  v_rec_a uuid;
  v_seq_1 bigint;
  v_seq_2 bigint;
  v_failed boolean;
begin
  -- Ensure synthetic auth.users rows exist inside this rollback transaction
  insert into auth.users (id, email) values (v_user_a, 'integrity-a@example.test')
    on conflict (id) do nothing;
  insert into auth.users (id, email) values (v_user_b, 'integrity-b@example.test')
    on conflict (id) do nothing;

  insert into public.workspaces (name, slug, type, created_by)
    values ('Integrity A', 'integrity-a-test', 'team', v_user_a)
    returning id into v_ws_a;
  insert into public.workspaces (name, slug, type, created_by)
    values ('Integrity B', 'integrity-b-test', 'team', v_user_b)
    returning id into v_ws_b;

  insert into public.workspace_members (workspace_id, user_id, role, status)
    values (v_ws_a, v_user_a, 'owner', 'active'), (v_ws_b, v_user_b, 'owner', 'active');

  insert into public.projects (workspace_id, name, slug, created_by)
    values (v_ws_a, 'Proj A', 'proj-a', v_user_a)
    returning id into v_proj_a;
  insert into public.projects (workspace_id, name, slug, created_by)
    values (v_ws_b, 'Proj B', 'proj-b', v_user_b)
    returning id into v_proj_b;

  -- 1. Cross-tenant composite FK rejection: Collection with Workspace A + Project B MUST fail
  v_failed := false;
  begin
    insert into public.collections (workspace_id, project_id, name, slug, created_by)
      values (v_ws_a, v_proj_b, 'Bad Cross', 'bad-cross', v_user_a);
  exception when foreign_key_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: cross-tenant collection FK was not rejected';
  end if;

  -- 2. Valid collection + record + duplicate revision rejection
  insert into public.collections (workspace_id, project_id, name, slug, created_by)
    values (v_ws_a, v_proj_a, 'Orders', 'orders', v_user_a)
    returning id into v_col_a;

  insert into public.records (workspace_id, project_id, collection_id, payload, revision)
    values (v_ws_a, v_proj_a, v_col_a, '{"qty":10}'::jsonb, 1)
    returning id into v_rec_a;

  insert into public.record_versions (
    workspace_id, project_id, collection_id, record_id, revision, payload_snapshot, change_type
  ) values (v_ws_a, v_proj_a, v_col_a, v_rec_a, 1, '{"qty":10}'::jsonb, 'insert');

  v_failed := false;
  begin
    insert into public.record_versions (
      workspace_id, project_id, collection_id, record_id, revision, payload_snapshot, change_type
    ) values (v_ws_a, v_proj_a, v_col_a, v_rec_a, 1, '{"qty":99}'::jsonb, 'update');
  exception when unique_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: duplicate record_version (record_id, revision) was not rejected';
  end if;

  -- 3. Oversized JSONB payload rejection (> 64 KiB)
  v_failed := false;
  begin
    insert into public.records (workspace_id, project_id, collection_id, payload, revision)
      values (v_ws_a, v_proj_a, v_col_a, jsonb_build_object('blob', repeat('x', 70000)), 1);
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: oversized record payload (> 64 KiB) was not rejected';
  end if;

  -- 4. Commit-safe cursor allocator monotonicity
  v_seq_1 := private.next_project_change_sequence(v_ws_a, v_proj_a);
  v_seq_2 := private.next_project_change_sequence(v_ws_a, v_proj_a);
  if v_seq_1 <> 1 or v_seq_2 <> 2 then
    raise exception 'FAIL: expected sequential project cursors 1, 2; got %, %', v_seq_1, v_seq_2;
  end if;

  -- 5. Sync conflicts resolved consistency check
  v_failed := false;
  begin
    insert into public.sync_conflicts (
      workspace_id, project_id, collection_id, record_id, conflict_type, server_revision, status
    ) values (v_ws_a, v_proj_a, v_col_a, v_rec_a, 'concurrent_update', 1, 'resolved');
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: resolved sync_conflict without resolved_at was not rejected';
  end if;

  raise notice 'PASS: Phase 06 integrity, composite FK, JSONB cap, cursor, and check constraints verified.';
end $$;

rollback;
