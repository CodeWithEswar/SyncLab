-- SyncLab Phase 12 — Incremental Pull Synchronization, Retention Boundaries & Snapshot Manifests
--
-- Never edit already-applied migrations (DB-003).
-- Adds:
--   1. `min_retained_sequence` on `public.project_change_cursors` to detect expired pull cursors.
--   2. `public.sync_snapshots` manifest ledger for bounded consistent snapshot bootstrap.
--   3. Composite index for efficient pull scans without OFFSET pagination.

alter table public.project_change_cursors
  add column if not exists min_retained_sequence bigint not null default 0;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'project_change_cursors_min_retained_valid'
      and conrelid = 'public.project_change_cursors'::regclass
  ) then
    alter table public.project_change_cursors
      add constraint project_change_cursors_min_retained_valid
      check (min_retained_sequence >= 0 and min_retained_sequence <= last_sequence);
  end if;
end $$;

create table if not exists public.sync_snapshots (
  snapshot_id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  stream_id text not null default 'default'
    constraint sync_snapshots_stream_len check (char_length(btrim(stream_id)) between 1 and 80),
  boundary_sequence bigint not null
    constraint sync_snapshots_boundary_nonneg check (boundary_sequence >= 0),
  total_records integer not null default 0
    constraint sync_snapshots_total_nonneg check (total_records >= 0),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '1 hour'),
  complete boolean not null default true,
  constraint sync_snapshots_expiry_after_create check (expires_at > created_at),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

create index if not exists idx_sync_snapshots_project_expires
  on public.sync_snapshots (workspace_id, project_id, expires_at desc);

alter table public.sync_snapshots enable row level security;
revoke all on table public.sync_snapshots from public, anon, authenticated;
grant select on table public.sync_snapshots to authenticated;

drop policy if exists sync_snapshots_select_member on public.sync_snapshots;
create policy sync_snapshots_select_member
  on public.sync_snapshots
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = sync_snapshots.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.status = 'active'
    )
  );
