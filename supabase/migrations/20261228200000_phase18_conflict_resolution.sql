-- SyncLab Phase 18: Versioned Resolution Policies, Durable Resolution Receipts & Operation Links
-- Backward-compatible additive migration; tenant-safe composite FKs and RLS.

CREATE TABLE IF NOT EXISTS public.resolution_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  collection_id uuid NULL,
  policy_version integer NOT NULL DEFAULT 1 CHECK (policy_version >= 1),
  default_strategy_id text NOT NULL,
  default_strategy_version integer NOT NULL DEFAULT 1 CHECK (default_strategy_version >= 1),
  automatic_resolution_enabled boolean NOT NULL DEFAULT false,
  allowed_strategies jsonb NOT NULL DEFAULT '["manual-resolution","server-wins"]'::jsonb,
  allow_lww_on_domain_sensitive boolean NOT NULL DEFAULT false,
  allow_client_wins_override boolean NOT NULL DEFAULT false,
  allow_negative_inventory boolean NOT NULL DEFAULT false,
  deletion_policy text NOT NULL DEFAULT 'manual-review' CHECK (deletion_policy IN ('delete-wins', 'manual-review')),
  created_by uuid NULL REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.conflict_resolutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  conflict_id uuid NOT NULL REFERENCES public.sync_conflicts (id) ON DELETE RESTRICT,
  resolution_request_id text NOT NULL CHECK (length(trim(resolution_request_id)) BETWEEN 1 AND 128),
  plan_fingerprint text NOT NULL,
  strategy_id text NOT NULL,
  strategy_version integer NOT NULL CHECK (strategy_version >= 1),
  policy_version integer NOT NULL CHECK (policy_version >= 1),
  actor_id uuid NULL REFERENCES auth.users (id) ON DELETE SET NULL,
  outcome text NOT NULL CHECK (outcome IN ('applied', 'no_change')),
  previous_revision bigint NULL,
  result_revision bigint NULL,
  proposed_payload jsonb NULL,
  proposed_deleted boolean NOT NULL DEFAULT false,
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 1000),
  committed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id) ON DELETE RESTRICT,
  UNIQUE (workspace_id, project_id, resolution_request_id)
);

CREATE TABLE IF NOT EXISTS public.resolution_operation_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  resolution_id uuid NOT NULL REFERENCES public.conflict_resolutions (id) ON DELETE RESTRICT,
  operation_id uuid NOT NULL,
  link_role text NOT NULL CHECK (link_role IN ('source_local', 'source_remote', 'superseded', 'compensation')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id) ON DELETE RESTRICT
);

ALTER TABLE public.resolution_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conflict_resolutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resolution_operation_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.resolution_policies FROM anon;
REVOKE ALL ON TABLE public.conflict_resolutions FROM anon;
REVOKE ALL ON TABLE public.resolution_operation_links FROM anon;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.resolution_policies FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.conflict_resolutions FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.resolution_operation_links FROM authenticated;

GRANT SELECT ON TABLE public.resolution_policies TO authenticated;
GRANT SELECT ON TABLE public.conflict_resolutions TO authenticated;
GRANT SELECT ON TABLE public.resolution_operation_links TO authenticated;

CREATE POLICY resolution_policies_member_select ON public.resolution_policies FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = resolution_policies.workspace_id AND m.user_id = auth.uid() AND m.status = 'active'));

CREATE POLICY conflict_resolutions_member_select ON public.conflict_resolutions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = conflict_resolutions.workspace_id AND m.user_id = auth.uid() AND m.status = 'active'));

CREATE POLICY resolution_links_member_select ON public.resolution_operation_links FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = resolution_operation_links.workspace_id AND m.user_id = auth.uid() AND m.status = 'active'));
