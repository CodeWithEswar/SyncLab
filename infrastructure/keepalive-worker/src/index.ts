export interface Env {
  /** Exact HTTPS `/health` URL of the deployed SyncLab API. */
  readonly API_HEALTH_URL: string;
  /** Exact HTTPS `/ready` URL of the deployed SyncLab API (derives DB + collections readiness). */
  readonly API_READY_URL?: string;
  /** Exact HTTPS `/internal/keepalive` URL to record real DB pings in `service_keepalive_status`. */
  readonly API_KEEPALIVE_URL: string;
  /** Exact HTTPS `/internal/status/ingest` URL to persist synthetic monitoring observations. */
  readonly API_STATUS_INGEST_URL?: string;
  /** Exact HTTPS URL of the deployed public SyncLab web application. */
  readonly WEB_APP_URL?: string;
  /** Exact HTTPS URL of the deployed SyncLab documentation portal. */
  readonly DOCS_URL?: string;
  /** Exact HTTPS Supabase Auth health endpoint for lightweight auth availability check. */
  readonly SUPABASE_HEALTH_URL?: string;
  /** Optional public Supabase publishable key (`sb_publishable_...`) sent as `apikey` to `/auth/v1/health`. */
  readonly SUPABASE_PUBLISHABLE_KEY?: string;
  /** Cloudflare Worker Secret matching Render's `KEEPALIVE_SECRET` env var. */
  readonly KEEPALIVE_SECRET?: string;
}

type ProbeStatus =
  'operational' | 'degraded' | 'partial_outage' | 'major_outage' | 'maintenance' | 'unknown';

interface CheckObservation {
  readonly serviceId: 'web' | 'docs' | 'api' | 'auth' | 'database' | 'collections';
  readonly executionId: string;
  readonly checkedAt: string;
  readonly status: ProbeStatus;
  readonly httpStatus: number | null;
  readonly latencyMs: number | null;
  readonly source: 'cloudflare_worker';
  readonly region: string | null;
  readonly failureReason: string | null;
}

const REQUEST_TIMEOUT_MS = 10_000;
const DB_KEEPALIVE_CRON = '0 */6 * * *';
const DEGRADED_LATENCY_MS = 2_500;

function parseAllowedHttpsUrl(raw: string, expectedPath?: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (expectedPath !== undefined && parsed.pathname !== expectedPath) return null;
    if (parsed.search.length > 0 || parsed.hash.length > 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function classifyHttpStatus(httpStatus: number, latencyMs: number): ProbeStatus {
  if (httpStatus >= 200 && httpStatus < 400) {
    return latencyMs >= DEGRADED_LATENCY_MS ? 'degraded' : 'operational';
  }
  if (httpStatus === 429 || httpStatus === 502 || httpStatus === 504) return 'partial_outage';
  return 'major_outage';
}

function sanitizeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Request failed';
  return raw.replace(/[\r\n]+/g, ' ').slice(0, 180);
}

async function probeHttp(
  serviceId: CheckObservation['serviceId'],
  rawUrl: string,
  expectedPath: string | undefined,
  runId: string,
  accept = 'text/html,application/json',
  extraHeaders?: Readonly<Record<string, string>>,
): Promise<CheckObservation> {
  const checkedAt = new Date().toISOString();
  const target = parseAllowedHttpsUrl(rawUrl, expectedPath);
  if (!target) {
    return {
      serviceId,
      executionId: `${runId}-${serviceId}`,
      checkedAt,
      status: 'unknown',
      httpStatus: null,
      latencyMs: null,
      source: 'cloudflare_worker',
      region: null,
      failureReason: 'Invalid configured probe URL',
    };
  }

  const started = Date.now();
  try {
    const response = await fetch(target.toString(), {
      method: 'GET',
      headers: {
        Accept: accept,
        'User-Agent': 'synclab-status-monitor/2.0',
        ...(extraHeaders ?? {}),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const latencyMs = Math.max(0, Date.now() - started);
    await response.body?.cancel();

    // Supabase GoTrue /auth/v1/health requires the public `apikey` header; if omitted and it
    // returns 401, report `unknown` (configuration needed) instead of a false outage.
    const missingAuthApiKey =
      serviceId === 'auth' && response.status === 401 && !extraHeaders?.['apikey'];
    const status = missingAuthApiKey ? 'unknown' : classifyHttpStatus(response.status, latencyMs);
    return {
      serviceId,
      executionId: `${runId}-${serviceId}`,
      checkedAt,
      status,
      httpStatus: response.status,
      latencyMs,
      source: 'cloudflare_worker',
      region: null,
      failureReason: response.ok
        ? null
        : missingAuthApiKey
          ? 'Missing SUPABASE_PUBLISHABLE_KEY for Auth health probe'
          : `HTTP ${response.status}`,
    };
  } catch (err) {
    return {
      serviceId,
      executionId: `${runId}-${serviceId}`,
      checkedAt,
      status: 'major_outage',
      httpStatus: null,
      latencyMs: Math.max(0, Date.now() - started),
      source: 'cloudflare_worker',
      region: null,
      failureReason: sanitizeError(err),
    };
  }
}

async function probeReadiness(rawUrl: string, runId: string): Promise<CheckObservation[]> {
  const checkedAt = new Date().toISOString();
  const target = parseAllowedHttpsUrl(rawUrl, '/ready');
  if (!target) return [];

  const started = Date.now();
  try {
    const response = await fetch(target.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'synclab-status-monitor/2.0' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const rttMs = Math.max(0, Date.now() - started);
    const body = (await response.json().catch(() => null)) as {
      checks?: Record<string, { status?: string; detail?: string }>;
    } | null;

    const mapCheck = (
      serviceId: 'database' | 'collections',
      check: { status?: string; detail?: string } | undefined,
    ): CheckObservation => {
      const readyStatus = check?.status;
      const detail = check?.detail ?? '';
      const msMatch = /(\d+)\s*ms/.exec(detail);
      const latencyMs = msMatch ? Number(msMatch[1]) : rttMs;
      let status: ProbeStatus = 'unknown';
      if (readyStatus === 'ready') {
        status = latencyMs >= DEGRADED_LATENCY_MS ? 'degraded' : 'operational';
      } else if (readyStatus === 'unavailable') {
        status = 'major_outage';
      } else if (readyStatus === 'not_configured') {
        status = 'unknown';
      }
      return {
        serviceId,
        executionId: `${runId}-${serviceId}`,
        checkedAt,
        status,
        httpStatus: response.status,
        latencyMs: Number.isFinite(latencyMs) ? latencyMs : rttMs,
        source: 'cloudflare_worker',
        region: null,
        failureReason:
          status === 'operational' ? null : detail.slice(0, 180) || `HTTP ${response.status}`,
      };
    };

    return [
      mapCheck('database', body?.checks?.database),
      mapCheck('collections', body?.checks?.collections),
    ];
  } catch (err) {
    const reason = sanitizeError(err);
    const rttMs = Math.max(0, Date.now() - started);
    return (['database', 'collections'] as const).map((serviceId) => ({
      serviceId,
      executionId: `${runId}-${serviceId}`,
      checkedAt,
      status: 'unknown',
      httpStatus: null,
      latencyMs: rttMs,
      source: 'cloudflare_worker',
      region: null,
      failureReason: reason,
    }));
  }
}

async function ingestChecks(env: Env, checks: readonly CheckObservation[]): Promise<void> {
  if (checks.length === 0) return;
  if (!env.KEEPALIVE_SECRET || env.KEEPALIVE_SECRET.trim().length < 16) {
    console.warn(
      JSON.stringify({
        event: 'status_ingest.secret_missing',
        count: checks.length,
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }

  const ingestUrl =
    env.API_STATUS_INGEST_URL ??
    env.API_KEEPALIVE_URL.replace('/internal/keepalive', '/internal/status/ingest');
  const target = parseAllowedHttpsUrl(ingestUrl, '/internal/status/ingest');
  if (!target) {
    console.error(
      JSON.stringify({
        event: 'status_ingest.invalid_url',
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }

  try {
    const response = await fetch(target.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${env.KEEPALIVE_SECRET}`,
        'User-Agent': 'synclab-status-monitor/2.0',
      },
      body: JSON.stringify({ checks }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await response.body?.cancel();
    console.log(
      JSON.stringify({
        event: 'status_ingest.completed',
        status: response.status,
        ok: response.ok,
        count: checks.length,
        timestamp: new Date().toISOString(),
      }),
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'status_ingest.error',
        error: sanitizeError(err),
        timestamp: new Date().toISOString(),
      }),
    );
  }
}

async function recordSupabaseKeepalive(env: Env): Promise<void> {
  const started = Date.now();
  if (!env.KEEPALIVE_SECRET || env.KEEPALIVE_SECRET.trim().length < 16) {
    console.warn(
      JSON.stringify({
        event: 'supabase_db.secret_missing',
        detail: 'Set KEEPALIVE_SECRET Worker secret and Render env var to record DB pings.',
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }

  const target = parseAllowedHttpsUrl(env.API_KEEPALIVE_URL, '/internal/keepalive');
  if (!target) {
    console.error(
      JSON.stringify({
        event: 'supabase_db.invalid_url',
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }

  try {
    const response = await fetch(target.toString(), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.KEEPALIVE_SECRET}`,
        'User-Agent': 'synclab-status-monitor/2.0',
      },
      body: '{}',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await response.body?.cancel();
    console.log(
      JSON.stringify({
        event: 'supabase_db.recorded',
        status: response.status,
        ok: response.ok,
        latencyMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      }),
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'supabase_db.error',
        latencyMs: Date.now() - started,
        error: sanitizeError(err),
        timestamp: new Date().toISOString(),
      }),
    );
  }
}

export default {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (controller.cron === DB_KEEPALIVE_CRON) {
      const tasks: Promise<void>[] = [recordSupabaseKeepalive(env)];
      if (env.SUPABASE_HEALTH_URL) {
        tasks.push(
          probeHttp(
            'auth',
            env.SUPABASE_HEALTH_URL,
            '/auth/v1/health',
            crypto.randomUUID(),
            'application/json',
          ).then((obs) => {
            console.log(
              JSON.stringify({
                event: 'supabase_auth.ping',
                status: obs.httpStatus,
                ok: obs.status === 'operational' || obs.status === 'degraded',
                latencyMs: obs.latencyMs,
                timestamp: obs.checkedAt,
              }),
            );
          }),
        );
      }
      ctx.waitUntil(Promise.allSettled(tasks).then(() => undefined));
      return;
    }

    const run = async (): Promise<void> => {
      const runId = crypto.randomUUID();
      const apiReadyUrl = env.API_READY_URL ?? env.API_HEALTH_URL.replace(/\/health$/, '/ready');
      const webUrl = env.WEB_APP_URL ?? 'https://synclb.vercel.app/';
      const docsUrl = env.DOCS_URL ?? 'https://synclb.vercel.app/docs';

      const probes: Promise<CheckObservation | CheckObservation[]>[] = [
        probeHttp('web', webUrl, undefined, runId),
        probeHttp('docs', docsUrl, undefined, runId),
        probeHttp('api', env.API_HEALTH_URL, '/health', runId, 'application/json'),
        probeReadiness(apiReadyUrl, runId),
      ];
      if (env.SUPABASE_HEALTH_URL) {
        const authHeaders = env.SUPABASE_PUBLISHABLE_KEY
          ? { apikey: env.SUPABASE_PUBLISHABLE_KEY }
          : undefined;
        probes.push(
          probeHttp(
            'auth',
            env.SUPABASE_HEALTH_URL,
            '/auth/v1/health',
            runId,
            'application/json',
            authHeaders,
          ),
        );
      }

      const settled = await Promise.allSettled(probes);
      const observations: CheckObservation[] = [];
      for (const item of settled) {
        if (item.status !== 'fulfilled') continue;
        if (Array.isArray(item.value)) observations.push(...item.value);
        else observations.push(item.value);
      }

      console.log(
        JSON.stringify({
          event: 'status_monitor.cycle',
          runId,
          count: observations.length,
          statuses: Object.fromEntries(observations.map((o) => [o.serviceId, o.status])),
          timestamp: new Date().toISOString(),
        }),
      );

      await ingestChecks(env, observations);
    };

    ctx.waitUntil(run());
  },

  async fetch(): Promise<Response> {
    return new Response(
      JSON.stringify({
        service: 'synclab-api-keepalive',
        status: 'ok',
        schedules: ['*/12 * * * *', DB_KEEPALIVE_CRON],
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      },
    );
  },
};
