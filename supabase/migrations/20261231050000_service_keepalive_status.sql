-- Keep-alive and service monitoring status table for Render API + Supabase PostgreSQL.
-- Bounded to one row per monitored service (zero unbounded log growth).
-- Writes are performed server-side by the authenticated Fastify API (`POST /internal/keepalive`).

CREATE TABLE IF NOT EXISTS public.service_keepalive_status (
  service_name text PRIMARY KEY CHECK (service_name IN ('render_api', 'supabase_db')),
  status text NOT NULL DEFAULT 'healthy' CHECK (status IN ('healthy', 'degraded', 'down')),
  http_status integer NULL CHECK (http_status IS NULL OR (http_status >= 100 AND http_status <= 599)),
  latency_ms integer NULL CHECK (latency_ms IS NULL OR latency_ms >= 0),
  last_checked_at timestamptz NOT NULL DEFAULT now(),
  last_healthy_at timestamptz NULL,
  consecutive_failures integer NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  total_pings bigint NOT NULL DEFAULT 0 CHECK (total_pings >= 0),
  last_error text NULL CHECK (last_error IS NULL OR char_length(last_error) <= 300),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.service_keepalive_status ENABLE ROW LEVEL SECURITY;

-- Least-privilege grants: no anon access, read-only for authenticated users.
REVOKE ALL ON TABLE public.service_keepalive_status FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.service_keepalive_status TO authenticated;

DROP POLICY IF EXISTS service_keepalive_select_authenticated ON public.service_keepalive_status;
CREATE POLICY service_keepalive_select_authenticated
  ON public.service_keepalive_status
  FOR SELECT
  TO authenticated
  USING (true);

INSERT INTO public.service_keepalive_status (
  service_name,
  status,
  http_status,
  latency_ms,
  last_checked_at,
  last_healthy_at,
  consecutive_failures,
  total_pings
)
VALUES
  ('render_api', 'healthy', 200, NULL, now(), now(), 0, 0),
  ('supabase_db', 'healthy', NULL, NULL, now(), now(), 0, 0)
ON CONFLICT (service_name) DO NOTHING;

COMMENT ON TABLE public.service_keepalive_status IS
  'Bounded uptime and keepalive status table updated by Fastify POST /internal/keepalive via Cloudflare Cron to prevent Supabase Free tier inactivity pause.';
