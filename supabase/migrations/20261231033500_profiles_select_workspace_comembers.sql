-- SyncLab — Allow active workspace co-members to read public profile identity
--
-- `public.workspace_member_directory` is a `security_invoker = true` view joining
-- `public.workspace_members` to `public.profiles`. Previously `public.profiles`
-- only had `profiles_select_own`, which caused every co-member's `display_name`
-- and `avatar_url` to evaluate to NULL (rendered as "SyncLab User" with a
-- fallback gradient orb) across Members, Invitations, and Activity pages.
--
-- `public.profiles` contains only public workspace identity columns
-- (`id`, `display_name`, `avatar_url`, `created_at`, `updated_at`) — no email
-- addresses or credentials. This policy grants SELECT strictly to authenticated
-- users who share at least one active workspace membership with the target user.

drop policy if exists profiles_select_workspace_comembers on public.profiles;

create policy profiles_select_workspace_comembers
  on public.profiles
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members me
      join public.workspace_members other
        on other.workspace_id = me.workspace_id
      where me.user_id = (select auth.uid())
        and me.status = 'active'
        and other.user_id = profiles.id
        and other.status = 'active'
    )
  );
