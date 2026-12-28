-- SyncLab Phase 19: Authoritative State-Based CRDT Persistence & Command Receipts
-- Additive migration; tenant-safe composite FKs and RLS.

CREATE TABLE IF NOT EXISTS public.crdt_states (
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  record_id uuid NOT NULL,
  crdt_type text NOT NULL CHECK (crdt_type IN ('g-counter', 'pn-counter', 'g-set', 'or-set', 'lww-register', 'crdt-map')),
  crdt_version integer NOT NULL DEFAULT 1 CHECK (crdt_version = 1),
  state_format_version integer NOT NULL DEFAULT 1 CHECK (state_format_version = 1),
  record_incarnation text NOT NULL,
  internal_state jsonb NOT NULL CHECK (pg_column_size(internal_state) <= 65536),
  projected_value jsonb NOT NULL CHECK (pg_column_size(projected_value) <= 65536),
  authoritative_revision bigint NOT NULL DEFAULT 1 CHECK (authoritative_revision >= 1),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, record_id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.crdt_replica_metadata (
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  replica_id text NOT NULL,
  replica_incarnation text NOT NULL,
  device_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, replica_id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.crdt_command_receipts (
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  command_id text NOT NULL,
  record_id uuid NOT NULL,
  replica_id text NOT NULL,
  event_id text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id, command_id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES public.projects (workspace_id, id) ON DELETE RESTRICT
);

ALTER TABLE public.crdt_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crdt_replica_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crdt_command_receipts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.crdt_states FROM anon;
REVOKE ALL ON TABLE public.crdt_replica_metadata FROM anon;
REVOKE ALL ON TABLE public.crdt_command_receipts FROM anon;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.crdt_states FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.crdt_replica_metadata FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.crdt_command_receipts FROM authenticated;

GRANT SELECT ON TABLE public.crdt_states TO authenticated;
GRANT SELECT ON TABLE public.crdt_replica_metadata TO authenticated;
GRANT SELECT ON TABLE public.crdt_command_receipts TO authenticated;

CREATE POLICY crdt_states_member_select ON public.crdt_states FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = crdt_states.workspace_id AND m.user_id = auth.uid() AND m.status = 'active'));

CREATE POLICY crdt_replica_metadata_member_select ON public.crdt_replica_metadata FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = crdt_replica_metadata.workspace_id AND m.user_id = auth.uid() AND m.status = 'active'));

CREATE POLICY crdt_command_receipts_member_select ON public.crdt_command_receipts FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = crdt_command_receipts.workspace_id AND m.user_id = auth.uid() AND m.status = 'active'));
