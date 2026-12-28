-- Phase 22: Network Topology Playground layout persistence
-- Local migration SQL only — NOT pushed live until authorized.
-- Stores presentation metadata only (coordinates, pinned, hidden flags) — zero credentials or payloads.

CREATE TABLE IF NOT EXISTS public.topology_layouts (
  layout_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  format_version integer NOT NULL DEFAULT 1 CHECK (format_version = 1),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  layout_mode text NOT NULL DEFAULT 'layered-horizontal' CHECK (
    layout_mode IN ('manual', 'layered-horizontal', 'layered-vertical', 'radial')
  ),
  nodes jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(nodes) = 'array')
    CHECK (pg_column_size(nodes) <= 131072),
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_topology_layouts_project_updated
  ON public.topology_layouts (workspace_id, project_id, updated_at DESC);

ALTER TABLE public.topology_layouts ENABLE ROW LEVEL SECURITY;

CREATE POLICY topology_layouts_select_member ON public.topology_layouts
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

REVOKE ALL ON public.topology_layouts FROM anon;
