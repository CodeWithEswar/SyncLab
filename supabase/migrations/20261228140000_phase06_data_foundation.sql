-- SyncLab Phase 06 — PostgreSQL Database Architecture, Storage Foundation & Data Integrity
--
-- Authoritative migration workflow: SQL migrations under `supabase/migrations/` are the
-- single source of truth. Never edit an already-applied shared migration (DB-003).
--
-- Security & correctness invariants:
--   - Composite tenant-safe foreign keys enforce `(workspace_id, project_id)` hierarchy (DB-005).
--   - All JSONB columns enforce object shape and byte-size caps via `pg_column_size` (DB-021).
--   - `change_log.sequence` is allocated via row-locked `private.next_project_change_sequence()`
--     instead of raw `nextval()` so sequence order matches transaction commit order (DB-015).
--   - Every table enables RLS with `REVOKE ALL` followed by explicit least-privilege grants.
--   - `project_change_cursors` and `idempotency_keys` have ZERO direct client grants/policies.
--   - `change_log`, `record_versions`, `sync_operations`, `sync_conflicts`, `sync_checkpoints`,
--     `simulation_runs`, `simulation_events`, `benchmark_results`, and `records` are read-only
--     for `authenticated` until future engine phases introduce verified mutation protocols.

-- ---------------------------------------------------------------------------
-- 0. Prerequisite Tenant-Safe Composite Unique Key on public.projects
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'projects_workspace_id_id_key'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_workspace_id_id_key unique (workspace_id, id);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Domain Enums (idempotent creation)
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.device_type as enum ('virtual', 'browser', 'node', 'mobile', 'external');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.device_status as enum ('active', 'paused', 'decommissioned');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.conflict_strategy as enum (
    'last_write_wins',
    'manual',
    'server_wins',
    'reject'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.operation_type as enum ('create', 'update', 'delete');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.operation_status as enum ('pending', 'applied', 'conflicted', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.change_type as enum ('insert', 'update', 'delete');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.conflict_type as enum (
    'concurrent_update',
    'delete_update',
    'update_delete',
    'schema_mismatch'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.conflict_status as enum ('open', 'resolved', 'dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.simulation_run_status as enum (
    'queued',
    'running',
    'completed',
    'failed',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2. Private Helper Triggers & Commit-Safe Cursor Allocator
-- ---------------------------------------------------------------------------
create or replace function private.protect_immutable_created_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.created_at <> old.created_at then
    raise exception 'created_at is immutable';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.protect_immutable_created_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Project Settings (Project Domain Extension)
-- ---------------------------------------------------------------------------
create table if not exists public.project_settings (
  workspace_id uuid not null,
  project_id uuid not null,
  settings jsonb not null default '{}'::jsonb
    constraint project_settings_json_object check (jsonb_typeof(settings) = 'object')
    constraint project_settings_size check (pg_column_size(settings) <= 16384),
  schema_version integer not null default 1
    constraint project_settings_schema_version check (schema_version >= 1),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, project_id),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- 4. Devices Domain
-- ---------------------------------------------------------------------------
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  name text not null
    constraint devices_name_len check (char_length(btrim(name)) between 1 and 80),
  device_type public.device_type not null default 'virtual',
  status public.device_status not null default 'active',
  metadata jsonb not null default '{}'::jsonb
    constraint devices_metadata_object check (jsonb_typeof(metadata) = 'object')
    constraint devices_metadata_size check (pg_column_size(metadata) <= 16384),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz null,
  unique (workspace_id, project_id, id),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

create index if not exists idx_devices_project_status
  on public.devices (workspace_id, project_id, status);

drop trigger if exists trg_devices_protect_timestamps on public.devices;
create trigger trg_devices_protect_timestamps
  before update on public.devices
  for each row
  execute function private.protect_immutable_created_at();

-- ---------------------------------------------------------------------------
-- 5. Datasets Domain: Collections, Records & Immutable Record Versions
-- ---------------------------------------------------------------------------
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  name text not null
    constraint collections_name_len check (char_length(btrim(name)) between 1 and 80),
  slug text not null
    constraint collections_slug_format check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$'),
  description text
    constraint collections_desc_len check (description is null or char_length(description) <= 400),
  schema_definition jsonb not null default '{}'::jsonb
    constraint collections_schema_object check (jsonb_typeof(schema_definition) = 'object')
    constraint collections_schema_size check (pg_column_size(schema_definition) <= 32768),
  schema_version integer not null default 1
    constraint collections_schema_version check (schema_version >= 1),
  conflict_strategy public.conflict_strategy not null default 'last_write_wins',
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz null,
  unique (workspace_id, project_id, slug),
  unique (workspace_id, project_id, id),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

create index if not exists idx_collections_project_active
  on public.collections (workspace_id, project_id, updated_at desc)
  where archived_at is null;

drop trigger if exists trg_collections_protect_timestamps on public.collections;
create trigger trg_collections_protect_timestamps
  before update on public.collections
  for each row
  execute function private.protect_immutable_created_at();

create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  collection_id uuid not null,
  payload jsonb not null default '{}'::jsonb
    constraint records_payload_object check (jsonb_typeof(payload) = 'object')
    constraint records_payload_size check (pg_column_size(payload) <= 65536),
  revision bigint not null default 1
    constraint records_revision_positive check (revision >= 1),
  schema_version integer not null default 1
    constraint records_schema_version check (schema_version >= 1),
  created_by_device_id uuid null,
  updated_by_device_id uuid null,
  last_operation_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null,
  unique (workspace_id, project_id, collection_id, id),
  foreign key (workspace_id, project_id, collection_id)
    references public.collections (workspace_id, project_id, id) on delete restrict,
  foreign key (workspace_id, project_id, created_by_device_id)
    references public.devices (workspace_id, project_id, id) on delete set null,
  foreign key (workspace_id, project_id, updated_by_device_id)
    references public.devices (workspace_id, project_id, id) on delete set null
);

-- Supports collection browsing and incremental active-record scans.
create index if not exists idx_records_collection_active_updated
  on public.records (collection_id, updated_at desc, id)
  where deleted_at is null;

create index if not exists idx_records_project_deleted
  on public.records (workspace_id, project_id, deleted_at)
  where deleted_at is not null;

drop trigger if exists trg_records_protect_timestamps on public.records;
create trigger trg_records_protect_timestamps
  before update on public.records
  for each row
  execute function private.protect_immutable_created_at();

create table if not exists public.record_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  collection_id uuid not null,
  record_id uuid not null,
  revision bigint not null
    constraint record_versions_revision_positive check (revision >= 1),
  payload_snapshot jsonb not null
    constraint record_versions_payload_object check (jsonb_typeof(payload_snapshot) = 'object')
    constraint record_versions_payload_size check (pg_column_size(payload_snapshot) <= 65536),
  operation_id uuid null,
  device_id uuid null,
  schema_version integer not null default 1
    constraint record_versions_schema_version check (schema_version >= 1),
  change_type public.change_type not null,
  created_at timestamptz not null default now(),
  unique (record_id, revision),
  foreign key (workspace_id, project_id, collection_id, record_id)
    references public.records (workspace_id, project_id, collection_id, id) on delete restrict,
  foreign key (workspace_id, project_id, device_id)
    references public.devices (workspace_id, project_id, id) on delete set null
);

create index if not exists idx_record_versions_project_created
  on public.record_versions (workspace_id, project_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. Synchronization Domain: Operations, Commit-Safe Cursors, Change Log, Checkpoints
-- ---------------------------------------------------------------------------
create table if not exists public.sync_operations (
  operation_id uuid not null,
  workspace_id uuid not null,
  project_id uuid not null,
  collection_id uuid not null,
  record_id uuid not null,
  device_id uuid null,
  operation_type public.operation_type not null,
  base_revision bigint null
    constraint sync_ops_base_revision_nonneg check (base_revision is null or base_revision >= 0),
  payload jsonb not null default '{}'::jsonb
    constraint sync_ops_payload_object check (jsonb_typeof(payload) = 'object')
    constraint sync_ops_payload_size check (pg_column_size(payload) <= 65536),
  payload_hash text not null
    constraint sync_ops_payload_hash_hex check (payload_hash ~ '^[a-f0-9]{64}$'),
  protocol_version integer not null default 1
    constraint sync_ops_protocol_version check (protocol_version >= 1),
  status public.operation_status not null default 'pending',
  result_revision bigint null
    constraint sync_ops_result_revision_positive check (result_revision is null or result_revision >= 1),
  received_at timestamptz not null default now(),
  processed_at timestamptz null,
  error_code text null
    constraint sync_ops_error_code_len check (error_code is null or char_length(error_code) between 1 and 64),
  primary key (workspace_id, project_id, operation_id),
  foreign key (workspace_id, project_id, collection_id)
    references public.collections (workspace_id, project_id, id) on delete restrict,
  foreign key (workspace_id, project_id, device_id)
    references public.devices (workspace_id, project_id, id) on delete set null
);

create index if not exists idx_sync_ops_project_received
  on public.sync_operations (workspace_id, project_id, received_at desc);

create index if not exists idx_sync_ops_record
  on public.sync_operations (workspace_id, project_id, record_id, received_at desc);

-- Internal commit-safe cursor allocator table (ZERO client access).
create table if not exists public.project_change_cursors (
  workspace_id uuid not null,
  project_id uuid not null,
  last_sequence bigint not null default 0
    constraint project_change_cursors_nonneg check (last_sequence >= 0),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, project_id),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

-- Allocates the next strictly commit-ordered sequence for a project.
-- Must be called inside the same transaction that inserts into `public.change_log`.
-- Row lock (`FOR UPDATE`) is held until COMMIT/ROLLBACK, eliminating sequence commit-order gaps.
create or replace function private.next_project_change_sequence(
  p_workspace_id uuid,
  p_project_id uuid
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next bigint;
begin
  insert into public.project_change_cursors (workspace_id, project_id, last_sequence, updated_at)
  values (p_workspace_id, p_project_id, 0, now())
  on conflict (workspace_id, project_id) do nothing;

  update public.project_change_cursors
  set last_sequence = last_sequence + 1,
      updated_at = now()
  where workspace_id = p_workspace_id
    and project_id = p_project_id
  returning last_sequence into v_next;

  return v_next;
end;
$$;

revoke execute on function private.next_project_change_sequence(uuid, uuid) from public, anon, authenticated;

create table if not exists public.change_log (
  workspace_id uuid not null,
  project_id uuid not null,
  sequence bigint not null
    constraint change_log_sequence_positive check (sequence >= 1),
  collection_id uuid not null,
  record_id uuid not null,
  operation_id uuid null,
  change_type public.change_type not null,
  record_revision bigint not null
    constraint change_log_revision_positive check (record_revision >= 1),
  payload jsonb not null default '{}'::jsonb
    constraint change_log_payload_object check (jsonb_typeof(payload) = 'object')
    constraint change_log_payload_size check (pg_column_size(payload) <= 65536),
  schema_version integer not null default 1
    constraint change_log_schema_version check (schema_version >= 1),
  committed_at timestamptz not null default now(),
  primary key (workspace_id, project_id, sequence),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade,
  foreign key (workspace_id, project_id, collection_id)
    references public.collections (workspace_id, project_id, id) on delete restrict
);

create index if not exists idx_change_log_collection_seq
  on public.change_log (workspace_id, project_id, collection_id, sequence);

create table if not exists public.sync_checkpoints (
  workspace_id uuid not null,
  project_id uuid not null,
  device_id uuid not null,
  stream_id text not null default 'default'
    constraint sync_checkpoints_stream_len check (char_length(btrim(stream_id)) between 1 and 80),
  last_acknowledged_sequence bigint not null default 0
    constraint sync_checkpoints_seq_nonneg check (last_acknowledged_sequence >= 0),
  protocol_version integer not null default 1
    constraint sync_checkpoints_protocol_version check (protocol_version >= 1),
  updated_at timestamptz not null default now(),
  last_successful_sync_at timestamptz null,
  primary key (workspace_id, project_id, device_id, stream_id),
  foreign key (workspace_id, project_id, device_id)
    references public.devices (workspace_id, project_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- 7. Reliability Domain: Idempotency Keys & Sync Conflicts
-- ---------------------------------------------------------------------------
-- Internal deduplication ledger (ZERO direct client access).
-- Retention horizon is explicit via `expires_at`; never claim infinite exactly-once delivery.
create table if not exists public.idempotency_keys (
  workspace_id uuid not null,
  project_id uuid not null,
  operation_id uuid not null,
  device_id uuid null,
  request_fingerprint text not null
    constraint idempotency_fingerprint_hex check (request_fingerprint ~ '^[a-f0-9]{64}$'),
  response_status integer not null
    constraint idempotency_status_valid check (response_status between 100 and 599),
  response_payload jsonb not null default '{}'::jsonb
    constraint idempotency_response_object check (jsonb_typeof(response_payload) = 'object')
    constraint idempotency_response_size check (pg_column_size(response_payload) <= 16384),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (workspace_id, project_id, operation_id),
  constraint idempotency_expiry_after_create check (expires_at > created_at),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade,
  foreign key (workspace_id, project_id, device_id)
    references public.devices (workspace_id, project_id, id) on delete set null
);

create index if not exists idx_idempotency_expires_at
  on public.idempotency_keys (expires_at);

create table if not exists public.sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  collection_id uuid not null,
  record_id uuid not null,
  operation_id uuid null,
  device_id uuid null,
  conflict_type public.conflict_type not null,
  base_revision bigint null
    constraint sync_conflicts_base_rev_nonneg check (base_revision is null or base_revision >= 0),
  server_revision bigint not null
    constraint sync_conflicts_server_rev_pos check (server_revision >= 1),
  base_payload jsonb null
    constraint sync_conflicts_base_obj check (base_payload is null or jsonb_typeof(base_payload) = 'object')
    constraint sync_conflicts_base_size check (base_payload is null or pg_column_size(base_payload) <= 65536),
  local_payload jsonb null
    constraint sync_conflicts_local_obj check (local_payload is null or jsonb_typeof(local_payload) = 'object')
    constraint sync_conflicts_local_size check (local_payload is null or pg_column_size(local_payload) <= 65536),
  remote_payload jsonb null
    constraint sync_conflicts_remote_obj check (remote_payload is null or jsonb_typeof(remote_payload) = 'object')
    constraint sync_conflicts_remote_size check (remote_payload is null or pg_column_size(remote_payload) <= 65536),
  status public.conflict_status not null default 'open',
  resolution_strategy public.conflict_strategy null,
  resolved_by uuid null references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz null,
  constraint sync_conflicts_resolved_consistency check (
    (status = 'open' and resolved_at is null)
    or (status <> 'open' and resolved_at is not null)
  ),
  foreign key (workspace_id, project_id, collection_id, record_id)
    references public.records (workspace_id, project_id, collection_id, id) on delete restrict,
  foreign key (workspace_id, project_id, device_id)
    references public.devices (workspace_id, project_id, id) on delete set null
);

create index if not exists idx_sync_conflicts_project_open
  on public.sync_conflicts (workspace_id, project_id, created_at desc)
  where status = 'open';

-- ---------------------------------------------------------------------------
-- 8. Simulation & Benchmark Domains (Contracts Only — Engines Deferred)
-- ---------------------------------------------------------------------------
create table if not exists public.failure_scenarios (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  name text not null
    constraint failure_scenarios_name_len check (char_length(btrim(name)) between 1 and 80),
  description text
    constraint failure_scenarios_desc_len check (description is null or char_length(description) <= 400),
  config jsonb not null default '{}'::jsonb
    constraint failure_scenarios_config_obj check (jsonb_typeof(config) = 'object')
    constraint failure_scenarios_config_size check (pg_column_size(config) <= 32768),
  schema_version integer not null default 1
    constraint failure_scenarios_schema_version check (schema_version >= 1),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, project_id, id),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

drop trigger if exists trg_failure_scenarios_protect_timestamps on public.failure_scenarios;
create trigger trg_failure_scenarios_protect_timestamps
  before update on public.failure_scenarios
  for each row
  execute function private.protect_immutable_created_at();

create table if not exists public.simulation_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  scenario_id uuid not null,
  seed text not null
    constraint simulation_runs_seed_len check (char_length(btrim(seed)) between 1 and 128),
  status public.simulation_run_status not null default 'queued',
  summary jsonb not null default '{}'::jsonb
    constraint simulation_runs_summary_obj check (jsonb_typeof(summary) = 'object')
    constraint simulation_runs_summary_size check (pg_column_size(summary) <= 32768),
  virtual_duration_ms bigint null
    constraint simulation_runs_virtual_dur_nonneg check (virtual_duration_ms is null or virtual_duration_ms >= 0),
  started_at timestamptz null,
  completed_at timestamptz null,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id, project_id, id),
  foreign key (workspace_id, project_id, scenario_id)
    references public.failure_scenarios (workspace_id, project_id, id) on delete restrict
);

create index if not exists idx_simulation_runs_project_created
  on public.simulation_runs (workspace_id, project_id, created_at desc);

create table if not exists public.simulation_events (
  workspace_id uuid not null,
  project_id uuid not null,
  simulation_run_id uuid not null,
  sequence bigint not null
    constraint simulation_events_seq_pos check (sequence >= 1),
  virtual_time_ms bigint not null
    constraint simulation_events_vtime_nonneg check (virtual_time_ms >= 0),
  event_type text not null
    constraint simulation_events_type_len check (char_length(btrim(event_type)) between 1 and 80),
  payload jsonb not null default '{}'::jsonb
    constraint simulation_events_payload_obj check (jsonb_typeof(payload) = 'object')
    constraint simulation_events_payload_size check (pg_column_size(payload) <= 16384),
  recorded_at timestamptz not null default now(),
  primary key (workspace_id, project_id, simulation_run_id, sequence),
  foreign key (workspace_id, project_id, simulation_run_id)
    references public.simulation_runs (workspace_id, project_id, id) on delete cascade
);

create table if not exists public.benchmark_results (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  simulation_run_id uuid null,
  benchmark_type text not null
    constraint benchmark_results_type_len check (char_length(btrim(benchmark_type)) between 1 and 80),
  configuration jsonb not null default '{}'::jsonb
    constraint benchmark_results_config_obj check (jsonb_typeof(configuration) = 'object')
    constraint benchmark_results_config_size check (pg_column_size(configuration) <= 16384),
  environment_metadata jsonb not null default '{}'::jsonb
    constraint benchmark_results_env_obj check (jsonb_typeof(environment_metadata) = 'object')
    constraint benchmark_results_env_size check (pg_column_size(environment_metadata) <= 16384),
  metrics jsonb not null default '{}'::jsonb
    constraint benchmark_results_metrics_obj check (jsonb_typeof(metrics) = 'object')
    constraint benchmark_results_metrics_size check (pg_column_size(metrics) <= 32768),
  schema_version integer not null default 1
    constraint benchmark_results_schema_version check (schema_version >= 1),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade,
  foreign key (workspace_id, project_id, simulation_run_id)
    references public.simulation_runs (workspace_id, project_id, id) on delete set null
);

create index if not exists idx_benchmark_results_project_created
  on public.benchmark_results (workspace_id, project_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 9. Enable RLS & Explicit Least-Privilege Grants
-- ---------------------------------------------------------------------------
alter table public.project_settings enable row level security;
alter table public.devices enable row level security;
alter table public.collections enable row level security;
alter table public.records enable row level security;
alter table public.record_versions enable row level security;
alter table public.sync_operations enable row level security;
alter table public.project_change_cursors enable row level security;
alter table public.change_log enable row level security;
alter table public.sync_checkpoints enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.sync_conflicts enable row level security;
alter table public.failure_scenarios enable row level security;
alter table public.simulation_runs enable row level security;
alter table public.simulation_events enable row level security;
alter table public.benchmark_results enable row level security;

revoke all on
  public.project_settings,
  public.devices,
  public.collections,
  public.records,
  public.record_versions,
  public.sync_operations,
  public.project_change_cursors,
  public.change_log,
  public.sync_checkpoints,
  public.idempotency_keys,
  public.sync_conflicts,
  public.failure_scenarios,
  public.simulation_runs,
  public.simulation_events,
  public.benchmark_results
from public, anon, authenticated;

-- Internal-only tables (`project_change_cursors`, `idempotency_keys`): ZERO client grants.

-- Read-only operational/history tables for workspace members.
grant select on
  public.project_settings,
  public.devices,
  public.collections,
  public.records,
  public.record_versions,
  public.sync_operations,
  public.change_log,
  public.sync_checkpoints,
  public.sync_conflicts,
  public.failure_scenarios,
  public.simulation_runs,
  public.simulation_events,
  public.benchmark_results
to authenticated;

-- Controlled metadata writes for authorized roles (`editor`+ / `admin`+).
grant insert (workspace_id, project_id, settings, schema_version)
  on public.project_settings to authenticated;
grant update (settings, schema_version, updated_at)
  on public.project_settings to authenticated;

grant insert (workspace_id, project_id, name, device_type, status, metadata, created_by)
  on public.devices to authenticated;
grant update (name, status, metadata, last_seen_at, updated_at)
  on public.devices to authenticated;
grant delete on public.devices to authenticated;

grant insert (
  workspace_id, project_id, name, slug, description,
  schema_definition, schema_version, conflict_strategy, created_by
) on public.collections to authenticated;
grant update (
  name, description, schema_definition, schema_version,
  conflict_strategy, archived_at, updated_at
) on public.collections to authenticated;
grant delete on public.collections to authenticated;

grant insert (workspace_id, project_id, name, description, config, schema_version, created_by)
  on public.failure_scenarios to authenticated;
grant update (name, description, config, schema_version, updated_at)
  on public.failure_scenarios to authenticated;
grant delete on public.failure_scenarios to authenticated;

-- RLS Policies: Project Settings
create policy "project_settings_select_member" on public.project_settings
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);
create policy "project_settings_insert_editor_plus" on public.project_settings
  for insert to authenticated
  with check (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'));
create policy "project_settings_update_editor_plus" on public.project_settings
  for update to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'))
  with check (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'));

-- RLS Policies: Devices
create policy "devices_select_member" on public.devices
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);
create policy "devices_insert_editor_plus" on public.devices
  for insert to authenticated
  with check (
    private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor')
    and created_by = (select auth.uid())
  );
create policy "devices_update_editor_plus" on public.devices
  for update to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'))
  with check (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'));
create policy "devices_delete_admin_owner" on public.devices
  for delete to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'));

-- RLS Policies: Collections
create policy "collections_select_member" on public.collections
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);
create policy "collections_insert_editor_plus" on public.collections
  for insert to authenticated
  with check (
    private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor')
    and created_by = (select auth.uid())
  );
create policy "collections_update_editor_plus" on public.collections
  for update to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'))
  with check (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'));
create policy "collections_delete_admin_owner" on public.collections
  for delete to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'));

-- RLS Policies: Read-only records & synchronization/history/simulation/benchmark tables
create policy "records_select_member" on public.records
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "record_versions_select_member" on public.record_versions
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "sync_operations_select_member" on public.sync_operations
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "change_log_select_member" on public.change_log
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "sync_checkpoints_select_member" on public.sync_checkpoints
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "sync_conflicts_select_member" on public.sync_conflicts
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "failure_scenarios_select_member" on public.failure_scenarios
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);
create policy "failure_scenarios_insert_editor_plus" on public.failure_scenarios
  for insert to authenticated
  with check (
    private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor')
    and created_by = (select auth.uid())
  );
create policy "failure_scenarios_update_editor_plus" on public.failure_scenarios
  for update to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'))
  with check (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'));
create policy "failure_scenarios_delete_admin_owner" on public.failure_scenarios
  for delete to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin'));

create policy "simulation_runs_select_member" on public.simulation_runs
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "simulation_events_select_member" on public.simulation_events
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);

create policy "benchmark_results_select_member" on public.benchmark_results
  for select to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) is not null);
