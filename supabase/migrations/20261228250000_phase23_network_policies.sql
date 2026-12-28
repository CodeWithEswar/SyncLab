-- Phase 23: Network Failure Injection Engine policy persistence
-- Local migration SQL only — NOT pushed live until authorized.
-- Scoped strictly to (workspace_id, project_id) via composite tenant FKs & RLS (NET-001, NET-026).

CREATE TABLE IF NOT EXISTS public.network_condition_policies (
  policy_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  device_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version = 1),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  enabled boolean NOT NULL DEFAULT false,
  blackout boolean NOT NULL DEFAULT false,
  seed text NOT NULL CHECK (char_length(seed) BETWEEN 1 AND 128),
  conditions jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(conditions) = 'object')
    CHECK (pg_column_size(conditions) <= 16384),
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, project_id, device_id),
  FOREIGN KEY (workspace_id, project_id, device_id)
    REFERENCES public.devices (workspace_id, project_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.network_fault_events (
  decision_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  device_id uuid NOT NULL,
  execution_id text NOT NULL,
  correlation_id text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  outcome text NOT NULL,
  injected_delay_ms integer NOT NULL DEFAULT 0 CHECK (injected_delay_ms >= 0),
  copy_index integer NOT NULL DEFAULT 0 CHECK (copy_index >= 0),
  seed text NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) <= 500),
  observed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id, device_id)
    REFERENCES public.devices (workspace_id, project_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_network_fault_events_observed
  ON public.network_fault_events (workspace_id, project_id, observed_at DESC);

ALTER TABLE public.network_condition_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_fault_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY network_policies_select_member ON public.network_condition_policies
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY network_events_select_member ON public.network_fault_events
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

REVOKE ALL ON public.network_condition_policies, public.network_fault_events FROM anon;
