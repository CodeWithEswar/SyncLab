-- Public Status Page & Persistent Monitoring History Schema
-- Extends existing `public.service_keepalive_status` without modifying or dropping it.
-- Bounded retention: raw checks pruned after 30 days once daily rollups exist.

CREATE TABLE IF NOT EXISTS public.status_services (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9_]{2,40}$'),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 80),
  service_group text NOT NULL CHECK (service_group IN ('Application', 'Core platform')),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 240),
  sort_order integer NOT NULL DEFAULT 0,
  is_public boolean NOT NULL DEFAULT true,
  check_interval_seconds integer NOT NULL DEFAULT 720 CHECK (check_interval_seconds >= 60),
  freshness_threshold_seconds integer NOT NULL DEFAULT 3600 CHECK (freshness_threshold_seconds >= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.status_checks (
  id bigserial PRIMARY KEY,
  service_id text NOT NULL REFERENCES public.status_services(id) ON DELETE CASCADE,
  execution_id text NOT NULL CHECK (char_length(execution_id) BETWEEN 8 AND 128),
  checked_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('operational', 'degraded', 'partial_outage', 'major_outage', 'maintenance', 'unknown')),
  http_status integer NULL CHECK (http_status IS NULL OR (http_status >= 100 AND http_status <= 599)),
  latency_ms integer NULL CHECK (latency_ms IS NULL OR latency_ms >= 0),
  source text NOT NULL DEFAULT 'cloudflare_worker' CHECK (char_length(source) BETWEEN 2 AND 64),
  region text NULL CHECK (region IS NULL OR char_length(region) <= 64),
  failure_reason text NULL CHECK (failure_reason IS NULL OR char_length(failure_reason) <= 200),
  UNIQUE (service_id, execution_id)
);

CREATE INDEX IF NOT EXISTS idx_status_checks_service_time
  ON public.status_checks (service_id, checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_status_checks_checked_at
  ON public.status_checks (checked_at DESC);

CREATE TABLE IF NOT EXISTS public.status_daily_rollups (
  service_id text NOT NULL REFERENCES public.status_services(id) ON DELETE CASCADE,
  day_utc date NOT NULL,
  total_checks integer NOT NULL DEFAULT 0 CHECK (total_checks >= 0),
  successful_checks integer NOT NULL DEFAULT 0 CHECK (successful_checks >= 0),
  degraded_checks integer NOT NULL DEFAULT 0 CHECK (degraded_checks >= 0),
  failed_checks integer NOT NULL DEFAULT 0 CHECK (failed_checks >= 0),
  avg_latency_ms integer NULL CHECK (avg_latency_ms IS NULL OR avg_latency_ms >= 0),
  p95_latency_ms integer NULL CHECK (p95_latency_ms IS NULL OR p95_latency_ms >= 0),
  max_latency_ms integer NULL CHECK (max_latency_ms IS NULL OR max_latency_ms >= 0),
  worst_status text NOT NULL DEFAULT 'operational' CHECK (worst_status IN ('operational', 'degraded', 'partial_outage', 'major_outage', 'maintenance', 'unknown')),
  incident_count integer NOT NULL DEFAULT 0 CHECK (incident_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service_id, day_utc)
);

CREATE TABLE IF NOT EXISTS public.status_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'incident' CHECK (kind IN ('incident', 'maintenance')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  status text NOT NULL CHECK (
    status IN (
      'investigating', 'identified', 'monitoring', 'resolved',
      'scheduled', 'in_progress', 'completed', 'cancelled'
    )
  ),
  impact text NOT NULL DEFAULT 'minor' CHECK (impact IN ('none', 'minor', 'major', 'critical')),
  affected_services text[] NOT NULL DEFAULT '{}',
  source_key text NULL UNIQUE,
  started_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz NULL,
  scheduled_start_at timestamptz NULL,
  scheduled_end_at timestamptz NULL,
  postmortem_markdown text NULL CHECK (postmortem_markdown IS NULL OR char_length(postmortem_markdown) <= 20000),
  published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_status_incidents_pub_started
  ON public.status_incidents (published, started_at DESC);

CREATE TABLE IF NOT EXISTS public.status_incident_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES public.status_incidents(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (
    status IN (
      'investigating', 'identified', 'monitoring', 'resolved',
      'scheduled', 'in_progress', 'completed', 'cancelled'
    )
  ),
  message text NOT NULL CHECK (char_length(message) BETWEEN 3 AND 2000),
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_status_incident_updates_incident_time
  ON public.status_incident_updates (incident_id, published_at ASC);

-- Enable RLS & apply strict least-privilege grants across all 5 tables.
ALTER TABLE public.status_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.status_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.status_daily_rollups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.status_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.status_incident_updates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.status_services FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.status_checks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.status_daily_rollups FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.status_incidents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.status_incident_updates FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.status_services TO authenticated;
GRANT SELECT ON TABLE public.status_daily_rollups TO authenticated;
GRANT SELECT ON TABLE public.status_incidents TO authenticated;
GRANT SELECT ON TABLE public.status_incident_updates TO authenticated;

DROP POLICY IF EXISTS status_services_select_auth ON public.status_services;
CREATE POLICY status_services_select_auth
  ON public.status_services FOR SELECT TO authenticated
  USING (is_public = true);

DROP POLICY IF EXISTS status_daily_rollups_select_auth ON public.status_daily_rollups;
CREATE POLICY status_daily_rollups_select_auth
  ON public.status_daily_rollups FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS status_incidents_select_auth ON public.status_incidents;
CREATE POLICY status_incidents_select_auth
  ON public.status_incidents FOR SELECT TO authenticated
  USING (published = true);

DROP POLICY IF EXISTS status_incident_updates_select_auth ON public.status_incident_updates;
CREATE POLICY status_incident_updates_select_auth
  ON public.status_incident_updates FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.status_incidents i
      WHERE i.id = incident_id AND i.published = true
    )
  );

-- Seed authoritative, independently verifiable public services.
INSERT INTO public.status_services (
  id, display_name, service_group, description, sort_order,
  check_interval_seconds, freshness_threshold_seconds
)
VALUES
  ('web', 'Web application', 'Application', 'Primary SyncLab web application hosted on Vercel.', 10, 720, 3600),
  ('docs', 'Documentation', 'Application', 'Public developer guides and API reference.', 20, 720, 3600),
  ('api', 'Core API', 'Core platform', 'Fastify HTTP API liveness and request handling.', 30, 720, 3600),
  ('auth', 'Authentication', 'Core platform', 'Supabase Auth sign-in and session verification.', 40, 720, 3600),
  ('database', 'PostgreSQL database', 'Core platform', 'Primary cloud database readiness and probe latency.', 50, 720, 3600),
  ('collections', 'Collections & storage', 'Core platform', 'Tenant-isolated dataset collections API readiness.', 60, 720, 3600)
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE public.status_services IS
  'Authoritative public service registry for the SyncLab /status portal.';
COMMENT ON TABLE public.status_checks IS
  'Bounded 30-day synthetic monitoring observations written exclusively by Fastify POST /internal/status/ingest.';
COMMENT ON TABLE public.status_daily_rollups IS
  'Daily UTC uptime and latency aggregates powering 90-day availability bars and trend charts.';
COMMENT ON TABLE public.status_incidents IS
  'Published incidents and scheduled maintenance windows for /status, RSS, and Atom feeds.';
COMMENT ON TABLE public.status_incident_updates IS
  'Immutable chronological update timeline for published status incidents.';
