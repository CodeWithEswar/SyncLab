-- Phase 24: Chaos Engineering Studio & Reliability Experiments
-- Local migration SQL only — NOT pushed live until authorized.
-- Complements existing Phase 06 public.failure_scenarios, public.simulation_runs, public.simulation_events.

CREATE TABLE IF NOT EXISTS public.experiment_assertion_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  run_id uuid NOT NULL,
  assertion_id text NOT NULL,
  assertion_type text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('critical', 'required', 'informational')),
  status text NOT NULL CHECK (status IN ('passed', 'failed', 'inconclusive', 'blocked', 'not-evaluated')),
  expected text NOT NULL,
  actual text NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) <= 500),
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.experiment_reports (
  run_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  scenario_id text NOT NULL,
  scenario_revision integer NOT NULL CHECK (scenario_revision >= 1),
  plan_fingerprint text NOT NULL CHECK (length(plan_fingerprint) = 64),
  execution_mode text NOT NULL CHECK (execution_mode IN ('deterministic_simulation', 'live_laboratory')),
  lifecycle text NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('passed', 'failed', 'inconclusive', 'blocked', 'cancelled')),
  report jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(report) = 'object')
    CHECK (pg_column_size(report) <= 131072),
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  completed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_experiment_reports_project_completed
  ON public.experiment_reports (workspace_id, project_id, completed_at DESC);

ALTER TABLE public.experiment_assertion_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experiment_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY experiment_assertions_select_member ON public.experiment_assertion_results
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY experiment_reports_select_member ON public.experiment_reports
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

REVOKE ALL ON public.experiment_assertion_results, public.experiment_reports FROM anon;
