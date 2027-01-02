-- Additive hardening & realtime migration for Phase 23 network policies.
-- Local migration SQL only — NOT pushed live without explicit user approval.
-- Reuses public.network_condition_policies and public.network_fault_events.

ALTER TABLE public.network_condition_policies
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users (id) ON DELETE RESTRICT;

-- Tighten RLS policies to private.workspace_role_of() matching repo security baseline.
DROP POLICY IF EXISTS network_policies_select_member ON public.network_condition_policies;
CREATE POLICY network_policies_select_member ON public.network_condition_policies
  FOR SELECT TO authenticated
  USING (private.workspace_role_of(workspace_id, (SELECT auth.uid())) IS NOT NULL);

DROP POLICY IF EXISTS network_events_select_member ON public.network_fault_events;
CREATE POLICY network_events_select_member ON public.network_fault_events
  FOR SELECT TO authenticated
  USING (private.workspace_role_of(workspace_id, (SELECT auth.uid())) IS NOT NULL);

-- Least-privilege grants: reads allowed for authenticated workspace members under RLS;
-- authoritative writes execute through the authorized Fastify API server transaction path.
REVOKE ALL ON public.network_condition_policies, public.network_fault_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.network_condition_policies, public.network_fault_events TO authenticated;

-- Keep updated_at honest & protect created_at immutability when trigger helper exists.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'private' AND p.proname = 'protect_immutable_created_at'
  ) THEN
    DROP TRIGGER IF EXISTS trg_network_policies_protect_created_at ON public.network_condition_policies;
    CREATE TRIGGER trg_network_policies_protect_created_at
      BEFORE UPDATE ON public.network_condition_policies
      FOR EACH ROW
      EXECUTE FUNCTION private.protect_immutable_created_at();
  END IF;
END $$;

-- Add network_condition_policies to supabase_realtime publication idempotently so
-- authorized sessions receive committed policy changes without polling.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'network_condition_policies'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.network_condition_policies;
  END IF;
END $$;
