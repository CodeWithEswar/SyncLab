-- SyncLab — Global Realtime Publication Migration (Phase RT-03)
--
-- Adds authorized, RLS-protected tables to `supabase_realtime` so committed
-- PostgreSQL mutations automatically signal connected clients, tabs, and
-- devices without polling or manual page refreshes.
--
-- Security & Safety Guarantees:
--   1. Does NOT weaken any RLS policy or grant new table privileges.
--      Supabase Realtime enforces SELECT RLS per subscriber row.
--   2. Uses DEFAULT replica identity (NO `REPLICA IDENTITY FULL` WAL bloat
--      and NO broadcast of full historical rows). Clients treat realtime
--      events strictly as minimal invalidation / wake-up signals and fetch
--      authoritative state through authorized API endpoints or sync protocol.
--   3. Excludes `public.status_checks` (not directly readable by `authenticated`;
--      monitoring continues via Fastify `/health`, `/ready`, and status APIs).
--   4. Strictly idempotent: safe to re-run without errors.
--   5. `public.notifications` was already added in
--      `20261231040000_notifications_system.sql`.
--
-- NOT automatically applied to live Supabase by this phase. Review and apply
-- through the sanctioned Supabase migration workflow once approved.

do $$
declare
  tbl text;
  realtime_tables text[] := array[
    'profiles',
    'workspaces',
    'workspace_members',
    'workspace_invitations',
    'projects',
    'collections',
    'devices',
    'operation_receipts',
    'change_log',
    'sync_checkpoints',
    'sync_conflicts',
    'simulation_sessions',
    'simulation_runs',
    'project_settings',
    'workspace_settings',
    'workspace_audit_events'
  ];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'Publication supabase_realtime not found; skipping table additions.';
    return;
  end if;

  foreach tbl in array realtime_tables loop
    if exists (
      select 1
      from pg_tables
      where schemaname = 'public'
        and tablename = tbl
    ) and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end
$$;
