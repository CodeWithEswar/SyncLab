export interface Env {
  /** Exact HTTPS `/health` URL of the deployed SyncLab API (never `/ready` or DB routes). */
  readonly API_HEALTH_URL: string;
}

const REQUEST_TIMEOUT_MS = 10_000;

function parseValidatedHealthUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.pathname !== '/health') return null;
    if (parsed.search.length > 0 || parsed.hash.length > 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function pingHealth(
  env: Env,
  trigger: 'cron' | 'manual',
): Promise<{
  readonly ok: boolean;
  readonly status?: number;
  readonly latencyMs: number;
  readonly error?: string;
}> {
  const started = Date.now();
  const target = parseValidatedHealthUrl(env.API_HEALTH_URL);
  if (!target) {
    console.error(
      JSON.stringify({
        event: 'keepalive.invalid_url',
        trigger,
        timestamp: new Date().toISOString(),
      }),
    );
    return {
      ok: false,
      latencyMs: 0,
      error: 'Invalid API_HEALTH_URL (must be https://.../health).',
    };
  }

  try {
    const response = await fetch(target.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'synclab-keepalive-worker/1.0' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // Drain/cancel body without buffering unbounded payloads into Worker memory.
    await response.body?.cancel();
    const latencyMs = Date.now() - started;

    console.log(
      JSON.stringify({
        event: 'keepalive.ping',
        trigger,
        status: response.status,
        ok: response.ok,
        latencyMs,
        timestamp: new Date().toISOString(),
      }),
    );

    return { ok: response.ok, status: response.status, latencyMs };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const message = err instanceof Error ? err.message : 'Request failed';
    console.error(
      JSON.stringify({
        event: 'keepalive.error',
        trigger,
        latencyMs,
        error: message,
        timestamp: new Date().toISOString(),
      }),
    );
    return { ok: false, latencyMs, error: message };
  }
}

export default {
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(pingHealth(env, 'cron'));
  },

  async fetch(): Promise<Response> {
    return new Response(
      JSON.stringify({
        service: 'synclab-api-keepalive',
        status: 'ok',
        schedule: '*/12 * * * *',
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      },
    );
  },
};
