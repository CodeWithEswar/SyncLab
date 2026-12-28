-- SyncLab Phase 13 — Advanced Idempotency, Fingerprint Versioning & Safe Identity Tombstones
--
-- Never edit already-applied migrations (DB-003).
-- Extends `public.operation_receipts` rather than introducing a competing receipt ledger.
-- Adds compact permanent `public.operation_identity_tombstones` so expired full receipts
-- never silently allow stale operations to re-execute (`IDEM-020`, `IDEM-021`).

alter table public.operation_receipts
  add column if not exists fingerprint_version text not null default 'jcs-sha256-v1',
  add column if not exists replay_count integer not null default 0,
  add column if not exists last_replayed_at timestamptz null;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'op_receipts_replay_count_nonneg'
      and conrelid = 'public.operation_receipts'::regclass
  ) then
    alter table public.operation_receipts
      add constraint op_receipts_replay_count_nonneg
      check (replay_count >= 0);
  end if;
end $$;

create table if not exists public.operation_identity_tombstones (
  workspace_id uuid not null,
  project_id uuid not null,
  operation_id uuid not null,
  operation_fingerprint text not null
    constraint op_tombstones_fingerprint_hex check (operation_fingerprint ~ '^[a-f0-9]{64}$'),
  fingerprint_version text not null default 'jcs-sha256-v1',
  outcome public.operation_receipt_outcome not null,
  original_committed_at timestamptz not null,
  archived_at timestamptz not null default now(),
  primary key (workspace_id, project_id, operation_id),
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

create index if not exists idx_op_tombstones_archived
  on public.operation_identity_tombstones (workspace_id, project_id, archived_at desc);

alter table public.operation_identity_tombstones enable row level security;
revoke all on table public.operation_identity_tombstones from public, anon, authenticated;
grant select on table public.operation_identity_tombstones to authenticated;

drop policy if exists op_tombstones_select_member on public.operation_identity_tombstones;
create policy op_tombstones_select_member
  on public.operation_identity_tombstones
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = operation_identity_tombstones.workspace_id
        and wm.user_id = (select auth.uid())
        and wm.status = 'active'
        and wm.role in ('owner', 'admin')
    )
  );
