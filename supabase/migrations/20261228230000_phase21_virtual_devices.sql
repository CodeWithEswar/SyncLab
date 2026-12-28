-- Phase 21: Virtual Device Engine registry extensions
-- Local migration SQL only — NOT pushed live until authorized.
-- Extends existing Phase 06 public.devices without modifying applied columns.

ALTER TABLE public.devices
  ADD COLUMN IF NOT EXISTS replica_id text NULL,
  ADD COLUMN IF NOT EXISTS incarnation_id uuid NULL,
  ADD COLUMN IF NOT EXISTS device_profile text NOT NULL DEFAULT 'desktop'
    CHECK (device_profile IN ('desktop', 'laptop', 'mobile', 'tablet', 'server', 'custom')),
  ADD COLUMN IF NOT EXISTS configuration_version integer NOT NULL DEFAULT 1
    CHECK (configuration_version >= 1),
  ADD COLUMN IF NOT EXISTS retired_at timestamptz NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_devices_project_replica_id
  ON public.devices (workspace_id, project_id, replica_id)
  WHERE replica_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.device_templates (
  template_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  display_name_pattern text NOT NULL CHECK (char_length(btrim(display_name_pattern)) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  profile text NOT NULL CHECK (profile IN ('desktop', 'laptop', 'mobile', 'tablet', 'server', 'custom')),
  initial_transport_mode text NOT NULL CHECK (initial_transport_mode IN ('enabled', 'isolated')),
  max_queued_operations integer NOT NULL DEFAULT 500 CHECK (max_queued_operations BETWEEN 10 AND 10000),
  configuration_version integer NOT NULL DEFAULT 1 CHECK (configuration_version >= 1),
  auto_sync_enabled boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.device_activity_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  device_id uuid NOT NULL,
  event_type text NOT NULL,
  execution_generation bigint NOT NULL CHECK (execution_generation >= 0),
  correlation_id uuid NOT NULL,
  summary text NOT NULL CHECK (char_length(summary) <= 500),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id, device_id)
    REFERENCES public.devices (workspace_id, project_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_device_activity_project_occurred
  ON public.device_activity_events (workspace_id, project_id, occurred_at DESC);

ALTER TABLE public.device_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_activity_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY device_templates_select_member ON public.device_templates
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY device_activity_select_member ON public.device_activity_events
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

REVOKE ALL ON public.device_templates, public.device_activity_events FROM anon;
