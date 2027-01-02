-- Internal actor state requires crdt:inspect-state. Receipt history remains separately scoped.
alter policy crdt_states_member_select on public.crdt_states
  to authenticated
  using (private.workspace_role_of(workspace_id, (select auth.uid())) in ('owner', 'admin', 'editor'));
