-- SyncLab Centralized Simulation Persistence (Sessions & Versioned Checkpoints)
--
-- Non-destructive additive migration. Does NOT alter existing chaos/failure_scenarios,
-- simulation_runs, simulation_events, or real project sync/record tables.
--
-- Security invariants:
--   - Strict tenant isolation via composite FK `(workspace_id, project_id) -> public.projects`.
--   - Checkpoints enforce `(workspace_id, project_id, session_id) -> public.simulation_sessions`.
--   - JSONB object shape + byte caps via `pg_column_size` (DB-021).
--   - RLS enabled + REVOKE ALL + least-privilege `authenticated` grants.
--   - Optimistic concurrency via monotonically increasing `revision` column.

do $$ begin
  create type public.simulation_persistence_mode as enum ('temporary', 'local', 'cloud');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.simulation_session_status as enum (
    'idle',
    'running',
    'paused',
    'completed',
    'failed',
    'archived'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.simulation_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  studio_id text not null
    constraint sim_sessions_studio_len check (char_length(btrim(studio_id)) between 2 and 64),
  name text not null
    constraint sim_sessions_name_len check (char_length(btrim(name)) between 1 and 120),
  description text null
    constraint sim_sessions_desc_len check (description is null or char_length(description) <= 400),
  scenario_id text null
    constraint sim_sessions_scenario_len check (scenario_id is null or char_length(scenario_id) <= 80),
  persistence_mode public.simulation_persistence_mode not null default 'cloud',
  status public.simulation_session_status not null default 'paused',
  engine_version text not null default '1.0.0'
    constraint sim_sessions_engine_ver_len check (char_length(btrim(engine_version)) between 1 and 32),
  state_schema_version integer not null default 1
    constraint sim_sessions_schema_ver_pos check (state_schema_version >= 1),
  revision integer not null default 1
    constraint sim_sessions_revision_pos check (revision >= 1),
  config jsonb not null default '{}'::jsonb
    constraint sim_sessions_config_obj check (jsonb_typeof(config) = 'object')
    constraint sim_sessions_config_size check (pg_column_size(config) <= 32768),
  latest_checkpoint_seq integer not null default 0
    constraint sim_sessions_cp_seq_nonneg check (latest_checkpoint_seq >= 0),
  created_by uuid not null references auth.users (id) on delete restrict,
  updated_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz null,
  unique (workspace_id, project_id, id),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

create index if not exists idx_simulation_sessions_project_updated
  on public.simulation_sessions (workspace_id, project_id, updated_at desc)
  where archived_at is null;

create index if not exists idx_simulation_sessions_project_studio
  on public.simulation_sessions (workspace_id, project_id, studio_id, updated_at desc);

drop trigger if exists trg_simulation_sessions_protect_timestamps on public.simulation_sessions;
create trigger trg_simulation_sessions_protect_timestamps
  before update on public.simulation_sessions
  for each row
  execute function private.protect_immutable_created_at();

create table if not exists public.simulation_checkpoints (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  session_id uuid not null,
  sequence_number integer not null
    constraint sim_checkpoints_seq_pos check (sequence_number >= 1),
  simulation_clock_iso timestamptz not null,
  engine_version text not null default '1.0.0'
    constraint sim_checkpoints_engine_ver_len check (char_length(btrim(engine_version)) between 1 and 32),
  state_schema_version integer not null default 1
    constraint sim_checkpoints_schema_ver_pos check (state_schema_version >= 1),
  checksum text not null
    constraint sim_checkpoints_checksum_hex check (checksum ~ '^[a-f0-9]{64}$'),
  state_payload jsonb not null
    constraint sim_checkpoints_payload_obj check (jsonb_typeof(state_payload) = 'object')
    constraint sim_checkpoints_payload_size check (pg_column_size(state_payload) <= 262144),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (session_id, sequence_number),
  foreign key (workspace_id, project_id, session_id)
    references public.simulation_sessions (workspace_id, project_id, id) on delete cascade
);

create index if not exists idx_simulation_checkpoints_session_seq
  on public.simulation_checkpoints (session_id, sequence_number desc);

alter table public.simulation_sessions enable row level security;
alter table public.simulation_checkpoints enable row level security;

revoke all on public.simulation_sessions, public.simulation_checkpoints from public, anon, authenticated;

grant select on public.simulation_sessions, public.simulation_checkpoints to authenticated;

grant insert (
  workspace_id, project_id, studio_id, name, description, scenario_id,
  persistence_mode, status, engine_version, state_schema_version,
  config, created_by, updated_by
) on public.simulation_sessions to authenticated;

grant update (
  name, description, scenario_id, status, config,
  revision, latest_checkpoint_seq, updated_by, updated_at, archived_at
) on public.simulation_sessions to authenticated;

grant delete on public.simulation_sessions to authenticated;

grant insert (
  workspace_id, project_id, session_id, sequence_number,
  simulation_clock_iso, engine_version, state_schema_version,
  checksum, state_payload, created_by
) on public.simulation_checkpoints to authenticated;

-- RLS policies: tenant isolation via private.workspace_role_of()
create policy "simulation_sessions_select_member" on public.simulation_sessions
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "simulation_sessions_insert_editor_plus" on public.simulation_sessions
  for insert to authenticated
  with check (
    private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor')
    and created_by = (select auth.uid())
    and updated_by = (select auth.uid())
  );

create policy "simulation_sessions_update_editor_plus" on public.simulation_sessions
  for update to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'))
  with check (
    private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor')
    and updated_by = (select auth.uid())
  );

create policy "simulation_sessions_delete_admin_owner" on public.simulation_sessions
  for delete to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'));

create policy "simulation_checkpoints_select_member" on public.simulation_checkpoints
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "simulation_checkpoints_insert_editor_plus" on public.simulation_checkpoints
  for insert to authenticated
  with check (
    private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor')
    and created_by = (select auth.uid())
  );
