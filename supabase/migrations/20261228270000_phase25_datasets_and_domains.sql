-- Phase 25: Datasets, Versioned Schemas, Inventory Movements, Exact Double-Entry Ledger & Snapshots
-- LOCAL ONLY — DO NOT APPLY LIVE WITHOUT EXPLICIT USER AUTHORIZATION.
-- Reuses Phase 06 collections, records, record_versions, sync_operations, and change_log.

create table if not exists public.collection_schema_versions (
  collection_id uuid not null,
  workspace_id uuid not null,
  project_id uuid not null,
  schema_version integer not null check (schema_version >= 1),
  domain_type text not null,
  lifecycle text not null check (lifecycle in ('draft', 'validated', 'published', 'deprecated', 'archived')),
  schema_json jsonb not null,
  created_at timestamptz not null default now(),
  published_at timestamptz null,
  primary key (collection_id, schema_version),
  foreign key (collection_id, workspace_id, project_id)
    references public.collections (id, workspace_id, project_id) on delete cascade
);

create table if not exists public.dataset_templates (
  template_id text not null,
  template_version integer not null check (template_version >= 1),
  name text not null,
  domain_type text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (template_id, template_version)
);

create table if not exists public.dataset_generation_runs (
  run_id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  collection_id uuid not null,
  generator_id text not null,
  generator_version integer not null check (generator_version >= 1),
  seed text not null,
  schema_version integer not null check (schema_version >= 1),
  config_fingerprint text not null check (char_length(config_fingerprint) = 64),
  requested_count integer not null check (requested_count >= 0 and requested_count <= 10000),
  actual_count integer not null check (actual_count >= 0),
  created_at timestamptz not null default now(),
  foreign key (collection_id, workspace_id, project_id)
    references public.collections (id, workspace_id, project_id) on delete cascade
);

create table if not exists public.dataset_import_jobs (
  job_id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  collection_id uuid not null,
  atomicity_mode text not null check (atomicity_mode in ('all_or_nothing', 'per_record', 'chunk_transaction', 'async_job')),
  duplicate_policy text not null check (duplicate_policy in ('reject', 'skip', 'create_new', 'update', 'manual_review')),
  lifecycle text not null,
  total_items integer not null check (total_items >= 0 and total_items <= 10000),
  committed_count integer not null default 0 check (committed_count >= 0),
  rejected_count integer not null default 0 check (rejected_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (collection_id, workspace_id, project_id)
    references public.collections (id, workspace_id, project_id) on delete cascade
);

create table if not exists public.inventory_movements (
  movement_id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  operation_id text not null,
  command_type text not null,
  product_id text not null,
  warehouse_id text not null,
  quantity_delta bigint not null check (quantity_delta <> 0),
  transfer_group_id text null,
  reverses_movement_id uuid null references public.inventory_movements (movement_id) on delete restrict,
  reason text null,
  created_at timestamptz not null default now(),
  unique (workspace_id, project_id, operation_id, warehouse_id)
);

create index if not exists idx_inventory_movements_lookup
  on public.inventory_movements (workspace_id, project_id, product_id, warehouse_id, created_at);

create table if not exists public.inventory_reservations (
  reservation_id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  product_id text not null,
  warehouse_id text not null,
  quantity bigint not null check (quantity > 0),
  status text not null check (status in ('active', 'released', 'fulfilled')),
  operation_id text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, project_id, operation_id)
);

create table if not exists public.ledger_accounts (
  account_id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  account_code text not null,
  name text not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  kind text not null check (kind in ('asset', 'liability', 'equity', 'income', 'expense')),
  allow_negative_balance boolean not null default false,
  balance_minor numeric(30, 0) not null default 0,
  created_at timestamptz not null default now(),
  unique (workspace_id, project_id, account_code)
);

create table if not exists public.journal_transactions (
  transaction_id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  operation_id text not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  description text not null,
  status text not null check (status in ('posted', 'reversed')),
  reverses_transaction_id uuid null references public.journal_transactions (transaction_id) on delete restrict,
  posted_at timestamptz not null default now(),
  unique (workspace_id, project_id, operation_id)
);

create table if not exists public.journal_entries (
  entry_id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.journal_transactions (transaction_id) on delete restrict,
  workspace_id uuid not null,
  project_id uuid not null,
  account_id uuid not null references public.ledger_accounts (account_id) on delete restrict,
  direction text not null check (direction in ('debit', 'credit')),
  amount_minor numeric(30, 0) not null check (amount_minor > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.dataset_snapshots (
  snapshot_id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  collection_id uuid not null,
  schema_version integer not null check (schema_version >= 1),
  consistency_boundary text not null check (consistency_boundary in ('device_local', 'authoritative_checkpoint')),
  record_count integer not null check (record_count >= 0),
  tombstone_count integer not null check (tombstone_count >= 0),
  checksum_sha256 text not null check (char_length(checksum_sha256) = 64),
  created_at timestamptz not null default now(),
  foreign key (collection_id, workspace_id, project_id)
    references public.collections (id, workspace_id, project_id) on delete cascade
);

-- Enable Row Level Security on every tenant-owned Phase 25 table (DB-003).
alter table public.collection_schema_versions enable row level security;
alter table public.dataset_generation_runs enable row level security;
alter table public.dataset_import_jobs enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.inventory_reservations enable row level security;
alter table public.ledger_accounts enable row level security;
alter table public.journal_transactions enable row level security;
alter table public.journal_entries enable row level security;
alter table public.dataset_templates enable row level security;
revoke all on public.dataset_templates from anon;
revoke insert, update, delete on public.dataset_templates from authenticated;
grant select on public.dataset_templates to authenticated;
create policy dataset_templates_select_authenticated
  on public.dataset_templates for select to authenticated using (true);

alter table public.dataset_snapshots enable row level security;
