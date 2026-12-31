import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PostgresClientManager } from '@synclab/postgres-adapter';
import { AppError } from '../../errors.js';

export interface DbVerificationSnapshot {
  readonly verifiedAt: string;
  readonly latencyMs: number;
}

export interface DbVerificationTracker {
  readonly recordSuccess: (latencyMs: number) => void;
  readonly getSnapshot: () => DbVerificationSnapshot | null;
}

export function createDbVerificationTracker(): DbVerificationTracker {
  let latest: DbVerificationSnapshot | null = null;
  return {
    recordSuccess(latencyMs: number) {
      latest = {
        verifiedAt: new Date().toISOString(),
        latencyMs: Math.max(0, Math.round(latencyMs)),
      };
    },
    getSnapshot() {
      return latest;
    },
  };
}

export interface MonitoringRouteDependencies {
  readonly postgresManager: PostgresClientManager | null;
  readonly keepaliveSecret: string | undefined;
  readonly dbVerification?: DbVerificationTracker | undefined;
}

export interface ServiceStatusRecord {
  readonly serviceName: 'render_api' | 'supabase_db';
  readonly status: 'healthy' | 'degraded' | 'down';
  readonly httpStatus: number | null;
  readonly latencyMs: number | null;
  readonly lastCheckedAt: string;
  readonly lastHealthyAt: string | null;
  readonly consecutiveFailures: number;
  readonly totalPings: number;
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function matchesSecret(authorizationHeader: string | undefined, expected: string): boolean {
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) return false;
  const presented = authorizationHeader.slice('Bearer '.length).trim();
  if (presented.length === 0) return false;
  return timingSafeEqual(sha256(presented), sha256(expected));
}

function mapStatusRow(row: Record<string, unknown>): ServiceStatusRecord {
  return {
    serviceName: row['service_name'] === 'render_api' ? 'render_api' : 'supabase_db',
    status:
      row['status'] === 'down' ? 'down' : row['status'] === 'degraded' ? 'degraded' : 'healthy',
    httpStatus: typeof row['http_status'] === 'number' ? row['http_status'] : null,
    latencyMs: typeof row['latency_ms'] === 'number' ? row['latency_ms'] : null,
    lastCheckedAt:
      row['last_checked_at'] instanceof Date
        ? row['last_checked_at'].toISOString()
        : String(row['last_checked_at']),
    lastHealthyAt:
      row['last_healthy_at'] instanceof Date
        ? row['last_healthy_at'].toISOString()
        : typeof row['last_healthy_at'] === 'string'
          ? row['last_healthy_at']
          : null,
    consecutiveFailures: Number(row['consecutive_failures'] ?? 0),
    totalPings: Number(row['total_pings'] ?? 0),
  };
}

/**
 * Registers keep-alive recording (`POST /internal/keepalive`, protected by constant-time
 * `KEEPALIVE_SECRET` check) and safe aggregate monitoring reads (`GET /status/monitoring`).
 */
export function registerMonitoringRoutes(
  app: FastifyInstance,
  deps: MonitoringRouteDependencies,
): void {
  app.get('/status/monitoring', async (_request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    if (!deps.postgresManager) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Monitoring status storage is not configured.',
      );
    }

    const started = performance.now();
    const result = await deps.postgresManager.query<Record<string, unknown>>(
      `SELECT service_name, status, http_status, latency_ms,
              last_checked_at, last_healthy_at, consecutive_failures, total_pings
       FROM public.service_keepalive_status
       ORDER BY service_name ASC`,
    );
    deps.dbVerification?.recordSuccess(performance.now() - started);

    return {
      status: 'ok' as const,
      checkedAt: new Date().toISOString(),
      services: result.rows.map(mapStatusRow),
    };
  });

  app.post('/internal/keepalive', async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    if (!deps.keepaliveSecret) {
      throw new AppError(
        503,
        'KEEPALIVE_NOT_CONFIGURED',
        'KEEPALIVE_SECRET is not configured on the API server.',
      );
    }

    if (!matchesSecret(request.headers.authorization, deps.keepaliveSecret)) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Invalid keep-alive credentials.');
    }

    if (!deps.postgresManager) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Direct PostgreSQL storage is not configured.',
      );
    }

    const started = performance.now();
    await deps.postgresManager.query('SELECT 1 AS ok');
    const dbLatencyMs = Math.max(0, Math.round(performance.now() - started));
    deps.dbVerification?.recordSuccess(dbLatencyMs);

    const updated = await deps.postgresManager.query<Record<string, unknown>>(
      `INSERT INTO public.service_keepalive_status (
         service_name, status, http_status, latency_ms,
         last_checked_at, last_healthy_at, consecutive_failures, total_pings, last_error, updated_at
       )
       VALUES
         ('render_api', 'healthy', 200, 0, now(), now(), 0, 1, NULL, now()),
         ('supabase_db', 'healthy', NULL, $1::integer, now(), now(), 0, 1, NULL, now())
       ON CONFLICT (service_name) DO UPDATE SET
         status = 'healthy',
         http_status = EXCLUDED.http_status,
         latency_ms = EXCLUDED.latency_ms,
         last_checked_at = now(),
         last_healthy_at = now(),
         consecutive_failures = 0,
         total_pings = public.service_keepalive_status.total_pings + 1,
         last_error = NULL,
         updated_at = now()
       RETURNING service_name, status, http_status, latency_ms,
                 last_checked_at, last_healthy_at, consecutive_failures, total_pings`,
      [dbLatencyMs],
    );

    return {
      ok: true,
      recordedAt: new Date().toISOString(),
      dbLatencyMs,
      services: updated.rows.map(mapStatusRow),
    };
  });
}
