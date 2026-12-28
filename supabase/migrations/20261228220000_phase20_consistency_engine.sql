-- Phase 20: Distributed Consistency & Convergence Engine
-- Composite (workspace_id, project_id) foreign keys enforce tenant isolation (CONS-027).

-- Tenant membership helper shared by Phase 20-24 RLS policies.
CREATE OR REPLACE FUNCTION public.is_workspace_member(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = (SELECT auth.uid())
      AND wm.status = 'active'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_workspace_member(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid) TO authenticated;

CREATE TABLE IF NOT EXISTS public.consistency_runs (
  verification_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  comparison_mode text NOT NULL CHECK (
    comparison_mode IN (
      'authoritative-replica-state',
      'local-working-state',
      'crdt-internal-state',
      'projected-application-state',
      'replication-metadata'
    )
  ),
  comparison_boundary text NULL,
  lifecycle text NOT NULL CHECK (
    lifecycle IN (
      'queued', 'capturing', 'comparing', 'classifying', 'planning',
      'reconciling', 'reverifying', 'completed', 'cancelled', 'failed', 'inconclusive'
    )
  ),
  status text NOT NULL CHECK (
    status IN (
      'equivalent', 'expected_lag', 'pending_local_changes', 'divergent',
      'incompatible', 'integrity_violation', 'inconclusive', 'unavailable', 'stale'
    )
  ),
  quiescence_status text NOT NULL,
  visited_nodes integer NOT NULL DEFAULT 0 CHECK (visited_nodes >= 0),
  excluded_branches integer NOT NULL DEFAULT 0 CHECK (excluded_branches >= 0),
  compared_records integer NOT NULL DEFAULT 0 CHECK (compared_records >= 0),
  finding_count integer NOT NULL DEFAULT 0 CHECK (finding_count >= 0),
  stale boolean NOT NULL DEFAULT false,
  summary text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  UNIQUE (workspace_id, project_id, verification_id),
  FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_consistency_runs_project_started
  ON public.consistency_runs (workspace_id, project_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.consistency_manifests (
  manifest_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  replica_id text NOT NULL,
  comparison_mode text NOT NULL,
  schema_version integer NOT NULL CHECK (schema_version >= 1),
  state_format_version integer NOT NULL CHECK (state_format_version >= 1),
  hash_format_version integer NOT NULL CHECK (hash_format_version >= 1),
  tree_format_version integer NOT NULL CHECK (tree_format_version >= 1),
  captured_checkpoint text NOT NULL,
  captured_generation bigint NOT NULL CHECK (captured_generation >= 0),
  record_count integer NOT NULL CHECK (record_count >= 0),
  tombstone_count integer NOT NULL CHECK (tombstone_count >= 0),
  root_fingerprint text NOT NULL CHECK (length(root_fingerprint) = 64),
  captured_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.consistency_findings (
  finding_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  verification_id uuid NOT NULL,
  classification text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  collection_id text NULL,
  record_id text NULL,
  explanation text NOT NULL,
  recommended_action text NOT NULL,
  safe_to_auto_reconcile boolean NOT NULL DEFAULT false,
  FOREIGN KEY (workspace_id, project_id, verification_id)
    REFERENCES public.consistency_runs (workspace_id, project_id, verification_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.reconciliation_runs (
  plan_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  verification_id uuid NOT NULL,
  requires_manual_review boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, project_id, plan_id),
  FOREIGN KEY (workspace_id, project_id, verification_id)
    REFERENCES public.consistency_runs (workspace_id, project_id, verification_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.reconciliation_actions (
  action_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  kind text NOT NULL,
  required_permission text NOT NULL,
  reason text NOT NULL,
  safe_auto_executable boolean NOT NULL DEFAULT false,
  target_service text NOT NULL,
  FOREIGN KEY (workspace_id, project_id, plan_id)
    REFERENCES public.reconciliation_runs (workspace_id, project_id, plan_id) ON DELETE CASCADE
);

ALTER TABLE public.consistency_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consistency_manifests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consistency_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY consistency_runs_select_member ON public.consistency_runs
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY consistency_manifests_select_member ON public.consistency_manifests
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY consistency_findings_select_member ON public.consistency_findings
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY reconciliation_runs_select_member ON public.reconciliation_runs
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY reconciliation_actions_select_member ON public.reconciliation_actions
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

REVOKE ALL ON public.consistency_runs, public.consistency_manifests,
  public.consistency_findings, public.reconciliation_runs,
  public.reconciliation_actions FROM anon;
