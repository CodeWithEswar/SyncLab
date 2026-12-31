-- SyncLab — Allow notification recipients to read public actor profile identity
--
-- Previously, `profiles_select_workspace_comembers` only allowed reading
-- `public.profiles` for *active* shared workspace members. When a member left
-- (`member.left`) or was removed (`member.removed`), their notification still
-- appeared in the recipient's inbox, but `actor_display_name` and `actor_avatar_url`
-- resolved to NULL.
--
-- `public.profiles` contains only public identity columns (`id`, `display_name`,
-- `avatar_url`, `created_at`, `updated_at`) — no email addresses or credentials.
-- This policy grants SELECT strictly for actors referenced by the caller's own
-- rows in `public.notifications`.

drop policy if exists profiles_select_notification_actors on public.profiles;

create policy profiles_select_notification_actors
  on public.profiles
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.notifications n
      where n.recipient_user_id = (select auth.uid())
        and n.actor_id = profiles.id
    )
  );
