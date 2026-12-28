-- SyncLab Phase 16: Backward-Compatible Causal Metadata & Replica Registry
-- Zero fabricated backfills for legacy records (CLK-024); all columns nullable.

ALTER TABLE public.records
  ADD COLUMN IF NOT EXISTS clock_version integer NULL CHECK (clock_version IS NULL OR clock_version = 1),
  ADD COLUMN IF NOT EXISTS causal_context jsonb NULL CHECK (causal_context IS NULL OR pg_column_size(causal_context) <= 16384),
  ADD COLUMN IF NOT EXISTS last_replica_id text NULL CHECK (last_replica_id IS NULL OR length(last_replica_id) BETWEEN 1 AND 64);

ALTER TABLE public.record_versions
  ADD COLUMN IF NOT EXISTS clock_version integer NULL CHECK (clock_version IS NULL OR clock_version = 1),
  ADD COLUMN IF NOT EXISTS causal_context jsonb NULL CHECK (causal_context IS NULL OR pg_column_size(causal_context) <= 16384),
  ADD COLUMN IF NOT EXISTS replica_id text NULL CHECK (replica_id IS NULL OR length(replica_id) BETWEEN 1 AND 64);

ALTER TABLE public.sync_operations
  ADD COLUMN IF NOT EXISTS clock_version integer NULL CHECK (clock_version IS NULL OR clock_version = 1),
  ADD COLUMN IF NOT EXISTS causal_context jsonb NULL CHECK (causal_context IS NULL OR pg_column_size(causal_context) <= 16384),
  ADD COLUMN IF NOT EXISTS replica_id text NULL CHECK (replica_id IS NULL OR length(replica_id) BETWEEN 1 AND 64);

ALTER TABLE public.change_log
  ADD COLUMN IF NOT EXISTS clock_version integer NULL CHECK (clock_version IS NULL OR clock_version = 1),
  ADD COLUMN IF NOT EXISTS causal_context jsonb NULL CHECK (causal_context IS NULL OR pg_column_size(causal_context) <= 16384),
  ADD COLUMN IF NOT EXISTS replica_id text NULL CHECK (replica_id IS NULL OR length(replica_id) BETWEEN 1 AND 64);

CREATE TABLE IF NOT EXISTS public.registered_replicas (
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  device_id uuid NOT NULL,
  replica_id text NOT NULL CHECK (replica_id ~ '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  clock_schema_version integer NOT NULL DEFAULT 1 CHECK (clock_schema_version = 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz NULL,
  PRIMARY KEY (workspace_id, project_id, replica_id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id) ON DELETE RESTRICT
);

ALTER TABLE public.registered_replicas ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.registered_replicas FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.registered_replicas FROM authenticated;
GRANT SELECT ON TABLE public.registered_replicas TO authenticated;

CREATE POLICY registered_replicas_member_select
  ON public.registered_replicas
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.workspace_id = registered_replicas.workspace_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
  );
