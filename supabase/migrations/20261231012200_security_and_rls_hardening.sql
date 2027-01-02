-- SyncLab security & RLS performance hardening (AUD-02, AUD-03, AUD-06)
-- Non-destructive, least-privilege, zero data changes.

-- 1. AUD-02: Revoke unused default grants on public view & Phase 25 server-only tables
revoke all on table public.workspace_member_directory from anon;
revoke delete, insert, update, truncate, references, trigger
  on table public.workspace_member_directory from authenticated;

revoke all on table
  public.collection_schema_versions,
  public.dataset_generation_runs,
  public.dataset_import_jobs,
  public.dataset_snapshots,
  public.inventory_movements,
  public.inventory_reservations,
  public.journal_entries,
  public.journal_transactions,
  public.ledger_accounts
from public, anon, authenticated;

-- 2. AUD-03: Revoke RPC execute on event-trigger helper in public schema
-- Hosted Supabase may supply this helper. Stock self-hosted images omit it.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;

-- 3. AUD-06: Wrap auth.uid() in (select auth.uid()) so Postgres evaluates it once per statement
alter policy "conflict_observations_member_select" on public.conflict_observations
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = conflict_observations.workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'::public.membership_status
  ));

alter policy "conflict_resolutions_member_select" on public.conflict_resolutions
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = conflict_resolutions.workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'::public.membership_status
  ));

alter policy "crdt_command_receipts_member_select" on public.crdt_command_receipts
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = crdt_command_receipts.workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'::public.membership_status
  ));

alter policy "crdt_replica_metadata_member_select" on public.crdt_replica_metadata
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = crdt_replica_metadata.workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'::public.membership_status
  ));

alter policy "crdt_states_member_select" on public.crdt_states
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = crdt_states.workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'::public.membership_status
  ));

alter policy "registered_replicas_member_select" on public.registered_replicas
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = registered_replicas.workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'::public.membership_status
  ));

alter policy "resolution_links_member_select" on public.resolution_operation_links
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = resolution_operation_links.workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'::public.membership_status
  ));

alter policy "resolution_policies_member_select" on public.resolution_policies
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = resolution_policies.workspace_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'::public.membership_status
  ));
