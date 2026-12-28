-- SyncLab Phase 11 — Real Push Synchronization, Operation Receipts & Authoritative Change Log
--
-- Never edit an already-applied shared migration (DB-003).
-- Security & correctness invariants:
--   - `public.operation_receipts` is the durable authoritative duplicate-effect ledger
--     keyed by `(workspace_id, project_id, operation_id)` (PUSH-010, PUSH-029).
--   - Composite tenant-safe foreign keys prevent cross-workspace/cross-project references (PUSH-030).
--   - Direct browser/client writes are denied; authenticated members with active workspace
--     membership receive scoped read-only SELECT access to receipts (owner/admin/editor)
--     and change_log (all active members).
--   - Server processor executes record mutation + record_version + change_log +
--     operation_receipt inside ONE PostgreSQL transaction via `@synclab/postgres-adapter`.

-- ---------------------------------------------------------------------------
-- 1. Operation Receipt Outcome Enum
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.operation_receipt_outcome as enum (
    'applied',
    'conflict',
    'rejected'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2. Authoritative Durable Operation Receipts
-- ---------------------------------------------------------------------------
create table if not exists public.operation_receipts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  operation_id uuid not null,
  device_id uuid null,
  actor_id uuid not null references auth.users (id) on delete restrict,
  collection_id uuid not null,
  record_id uuid not null,
  operation_fingerprint text not null
    constraint op_receipts_fingerprint_hex check (operation_fingerprint ~ '^[a-f0-9]{64}$'),
  outcome public.operation_receipt_outcome not null,
  resulting_revision bigint null
    constraint op_receipts_revision_positive check (resulting_revision is null or resulting_revision >= 1),
  change_log_sequence bigint null
    constraint op_receipts_change_seq_positive check (change_log_sequence is null or change_log_sequence >= 1),
  conflict_id uuid null,
  error_code text null
    constraint op_receipts_error_code_len check (error_code is null or char_length(error_code) between 1 and 64),
  committed_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days'),
  constraint op_receipts_unique_scope unique (workspace_id, project_id, operation_id),
  constraint op_receipts_expiry_after_commit check (expires_at > committed_at),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade,
  foreign key (workspace_id, project_id, collection_id)
    references public.collections (workspace_id, project_id, id) on delete restrict,
  foreign key (workspace_id, project_id, device_id)
    references public.devices (workspace_id, project_id, id) on delete set null
);

create index if not exists idx_operation_receipts_project_committed
  on public.operation_receipts (workspace_id, project_id, committed_at desc);

create index if not exists idx_operation_receipts_expires_at
  on public.operation_receipts (expires_at);

-- ---------------------------------------------------------------------------
-- 3. Extend change_log with optional operation fingerprint for traceability
-- ---------------------------------------------------------------------------
alter table public.change_log
  add column if not exists operation_fingerprint text null;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'change_log_operation_fingerprint_hex'
      and conrelid = 'public.change_log'::regclass
  ) then
    alter table public.change_log
      add constraint change_log_operation_fingerprint_hex
      check (operation_fingerprint is null or operation_fingerprint ~ '^[a-f0-9]{64}$');
  end if;
end $$;

create index if not exists idx_sync_conflicts_operation
  on public.sync_conflicts (workspace_id, project_id, operation_id)
  where operation_id is not null;

-- ---------------------------------------------------------------------------
-- 4. Least-Privilege RLS & Grants on operation_receipts
-- ---------------------------------------------------------------------------
alter table public.operation_receipts enable row level security;

revoke all on table public.operation_receipts from public, anon, authenticated;
grant select on table public.operation_receipts to authenticated;

drop policy if exists operation_receipts_select_member on public.operation_receipts;
create policy operation_receipts_select_member
  on public.operation_receipts
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = operation_receipts.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.status = 'active'
        and wm.role in ('owner', 'admin', 'editor')
    )
  );
