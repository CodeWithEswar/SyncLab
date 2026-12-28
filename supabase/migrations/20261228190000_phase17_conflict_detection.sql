-- SyncLab Phase 17: Durable Conflict Registry Extension & Deduplicated Observations
-- Backward-compatible nullable columns; zero destructive schema changes.

ALTER TABLE public.sync_conflicts
  ADD COLUMN IF NOT EXISTS conflict_fingerprint text NULL CHECK (conflict_fingerprint IS NULL OR length(conflict_fingerprint) BETWEEN 1 AND 512),
  ADD COLUMN IF NOT EXISTS classification text NULL CHECK (classification IS NULL OR length(classification) BETWEEN 1 AND 64),
  ADD COLUMN IF NOT EXISTS classification_version text NULL DEFAULT 'conflict-v1',
  ADD COLUMN IF NOT EXISTS detector_version text NULL DEFAULT 'conflict-v1',
  ADD COLUMN IF NOT EXISTS causal_relationship text NULL,
  ADD COLUMN IF NOT EXISTS changed_field_paths jsonb NULL CHECK (changed_field_paths IS NULL OR jsonb_typeof(changed_field_paths) = 'array'),
  ADD COLUMN IF NOT EXISTS overlapping_field_paths jsonb NULL CHECK (overlapping_field_paths IS NULL OR jsonb_typeof(overlapping_field_paths) = 'array'),
  ADD COLUMN IF NOT EXISTS evidence_completeness text NULL,
  ADD COLUMN IF NOT EXISTS observation_count integer NOT NULL DEFAULT 1 CHECK (observation_count >= 1);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_conflicts_dedup_fingerprint
  ON public.sync_conflicts (workspace_id, project_id, conflict_fingerprint)
  WHERE conflict_fingerprint IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.conflict_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  conflict_id uuid NOT NULL REFERENCES public.sync_conflicts (id) ON DELETE RESTRICT,
  observed_by text NOT NULL CHECK (length(trim(observed_by)) BETWEEN 1 AND 128),
  note text NULL CHECK (note IS NULL OR length(note) <= 512),
  observed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id) ON DELETE RESTRICT
);

ALTER TABLE public.conflict_observations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.conflict_observations FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.conflict_observations FROM authenticated;
GRANT SELECT ON TABLE public.conflict_observations TO authenticated;

CREATE POLICY conflict_observations_member_select
  ON public.conflict_observations
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.workspace_id = conflict_observations.workspace_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
  );
