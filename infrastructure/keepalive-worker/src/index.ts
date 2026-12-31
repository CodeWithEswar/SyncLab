export interface Env {
  /** Exact HTTPS `/health` URL of the deployed SyncLab API. */
  readonly API_HEALTH_URL: string;
  /** Exact HTTPS `/internal/keepalive` URL to record real DB pings in `service_keepalive_status`. */
  readonly API_KEEPALIVE_URL: string;
  /** Exact HTTPS Supabase Auth health endpoint for lightweight fallback heartbeat. */
  readonly SUPABASE_HEALTH_URL?: string;
  /** Cloudflare Worker Secret matching Render's `KEEPALIVE_SECRET` env var. */
  readonly KEEPALIVE_SECRET?: string;
}

const REQUEST_TIMEOUT_MS = 10_000;
const DB_KEEPALIVE_CRON = '0 */6 * * *';

function parseAllowedHttpsUrl(raw: string, expectedPath: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.pathname !== expectedPath) return null;
    if (parsed.search.length > 0 || parsed.hash.length > 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function pingGet(eventPrefix: string, rawUrl: string, expectedPath: string): Promise<void> {
  const started = Date.now();
  const target = parseAllowedHttpsUrl(rawUrl, expectedPath);
  if (!target) {
    console.error(
      JSON.stringify({
        event: `${eventPrefix}.invalid_url`,
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }

  try {
    const response = await fetch(target.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'synclab-keepalive-worker/1.1' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await response.body?.cancel();
    console.log(
      JSON.stringify({
        event: `${eventPrefix}.ping`,
        status: response.status,
        ok: response.ok,
        latencyMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      }),
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        event: `${eventPrefix}.error`,
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : 'Request failed',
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
        Authorization: `Bearer ${env.KEEPALIVE_SECRET}`,
        'User-Agent': 'synclab-keepalive-worker/1.1',
      },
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
        error: err instanceof Error ? err.message : 'Request failed',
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
        tasks.push(pingGet('supabase_auth', env.SUPABASE_HEALTH_URL, '/auth/v1/health'));
      }
      ctx.waitUntil(Promise.allSettled(tasks).then(() => undefined));
      return;
    }

    ctx.waitUntil(pingGet('render_api', env.API_HEALTH_URL, '/health'));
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
