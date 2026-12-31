import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PostgresClientManager } from '@synclab/postgres-adapter';
import { AppError } from '../../errors.js';
import {
  buildDailyWindow,
  computePercentile,
  deriveOverallStatus,
  pickWorstStatus,
  rangeToDays,
  rangeToHours,
} from './status-helpers.js';
import type {
  IncidentImpact,
  IncidentStatus,
  LatencyPoint,
  PublicIncidentDetail,
  PublicIncidentSummary,
  PublicIncidentUpdate,
  PublicServiceStatus,
  PublicStatusSnapshot,
  ServiceAvailabilityStatus,
  StatusTimeRange,
} from './types.js';
import { buildAtomFeed, buildRssFeed, computeFeedEtag } from './xml-feeds.js';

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
  readonly publicSiteUrl?: string | undefined;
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

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE_INCIDENT_STATUSES = new Set<IncidentStatus>([
  'investigating',
  'identified',
  'monitoring',
]);
const ACTIVE_MAINTENANCE_STATUSES = new Set<IncidentStatus>(['scheduled', 'in_progress']);

const checkInputSchema = z
  .object({
    serviceId: z.enum(['web', 'docs', 'api', 'auth', 'database', 'collections']),
    executionId: z.string().trim().min(8).max(128),
    checkedAt: z.string().datetime().optional(),
    status: z.enum([
      'operational',
      'degraded',
      'partial_outage',
      'major_outage',
      'maintenance',
      'unknown',
    ]),
    httpStatus: z.number().int().min(100).max(599).nullable().optional(),
    latencyMs: z.number().int().min(0).max(120_000).nullable().optional(),
    source: z.string().trim().min(2).max(64).default('cloudflare_worker'),
    region: z.string().trim().max(64).nullable().optional(),
    failureReason: z.string().trim().max(200).nullable().optional(),
  })
  .strict();

const ingestBatchSchema = z
  .object({
    checks: z.array(checkInputSchema).min(1).max(20),
  })
  .strict();

const rangeQuerySchema = z.enum(['24h', '7d', '30d', '90d']).catch('90d');

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function matchesSecret(authorizationHeader: string | undefined, expected: string): boolean {
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) return false;
  const presented = authorizationHeader.slice('Bearer '.length).trim();
  if (presented.length === 0) return false;
  return timingSafeEqual(sha256(presented), sha256(expected));
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function toIsoNullable(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' ? value : null;
}

function mapStatusRow(row: Record<string, unknown>): ServiceStatusRecord {
  return {
    serviceName: row['service_name'] === 'render_api' ? 'render_api' : 'supabase_db',
    status:
      row['status'] === 'down' ? 'down' : row['status'] === 'degraded' ? 'degraded' : 'healthy',
    httpStatus: typeof row['http_status'] === 'number' ? row['http_status'] : null,
    latencyMs: typeof row['latency_ms'] === 'number' ? row['latency_ms'] : null,
    lastCheckedAt: toIso(row['last_checked_at']),
    lastHealthyAt: toIsoNullable(row['last_healthy_at']),
    consecutiveFailures: Number(row['consecutive_failures'] ?? 0),
    totalPings: Number(row['total_pings'] ?? 0),
  };
}

function mapUpdateRow(row: Record<string, unknown>): PublicIncidentUpdate {
  return {
    id: String(row['id']),
    status: row['status'] as IncidentStatus,
    message: String(row['message']),
    publishedAt: toIso(row['published_at']),
  };
}

function mapIncidentSummary(
  row: Record<string, unknown>,
  updatesByIncident: ReadonlyMap<string, PublicIncidentUpdate[]>,
): PublicIncidentSummary {
  const id = String(row['id']);
  const updates = updatesByIncident.get(id) ?? [];
  const latestUpdate = updates.length > 0 ? (updates[updates.length - 1] ?? null) : null;
  const affected = Array.isArray(row['affected_services'])
    ? (row['affected_services'] as unknown[]).map(String)
    : [];
  return {
    id,
    kind: row['kind'] === 'maintenance' ? 'maintenance' : 'incident',
    title: String(row['title']),
    status: row['status'] as IncidentStatus,
    impact: (row['impact'] as IncidentImpact) ?? 'minor',
    affectedServices: affected,
    startedAt: toIso(row['started_at']),
    resolvedAt: toIsoNullable(row['resolved_at']),
    scheduledStartAt: toIsoNullable(row['scheduled_start_at']),
    scheduledEndAt: toIsoNullable(row['scheduled_end_at']),
    latestUpdate,
    updatedAt: toIso(row['updated_at']),
  };
}

async function fetchPublishedIncidents(
  pg: PostgresClientManager,
  limit = 40,
): Promise<PublicIncidentSummary[]> {
  const incRes = await pg.query<Record<string, unknown>>(
    `SELECT id, kind, title, status, impact, affected_services,
            started_at, resolved_at, scheduled_start_at, scheduled_end_at, updated_at
     FROM public.status_incidents
     WHERE published = true
     ORDER BY started_at DESC
     LIMIT $1`,
    [limit],
  );
  if (incRes.rows.length === 0) return [];

  const ids = incRes.rows.map((r) => String(r['id']));
  const updRes = await pg.query<Record<string, unknown>>(
    `SELECT id, incident_id, status, message, published_at
     FROM public.status_incident_updates
     WHERE incident_id = ANY($1::uuid[])
     ORDER BY published_at ASC`,
    [ids],
  );

  const byInc = new Map<string, PublicIncidentUpdate[]>();
  for (const row of updRes.rows) {
    const incId = String(row['incident_id']);
    const list = byInc.get(incId) ?? [];
    list.push(mapUpdateRow(row));
    byInc.set(incId, list);
  }

  return incRes.rows.map((row) => mapIncidentSummary(row, byInc));
}

async function recomputeDailyRollupAndIncidents(
  pg: PostgresClientManager,
  serviceId: string,
  dayUtc: string,
): Promise<void> {
  const agg = await pg.query<Record<string, unknown>>(
    `SELECT
       COUNT(*)::int AS total_checks,
       COUNT(*) FILTER (WHERE status = 'operational')::int AS successful_checks,
       COUNT(*) FILTER (WHERE status = 'degraded')::int AS degraded_checks,
       COUNT(*) FILTER (WHERE status IN ('partial_outage', 'major_outage'))::int AS failed_checks,
       ROUND(AVG(latency_ms))::int AS avg_latency_ms,
       ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms))::int AS p95_latency_ms,
       MAX(latency_ms)::int AS max_latency_ms,
       BOOL_OR(status = 'major_outage') AS has_major,
       BOOL_OR(status = 'partial_outage') AS has_partial,
       BOOL_OR(status = 'degraded') AS has_degraded,
       BOOL_OR(status = 'maintenance') AS has_maintenance
     FROM public.status_checks
     WHERE service_id = $1
       AND (checked_at AT TIME ZONE 'UTC')::date = $2::date`,
    [serviceId, dayUtc],
  );

  const row = agg.rows[0];
  if (!row || Number(row['total_checks'] ?? 0) === 0) return;

  let worst: ServiceAvailabilityStatus = 'operational';
  if (row['has_major']) worst = pickWorstStatus(worst, 'major_outage');
  else if (row['has_partial']) worst = pickWorstStatus(worst, 'partial_outage');
  else if (row['has_degraded']) worst = pickWorstStatus(worst, 'degraded');
  else if (row['has_maintenance']) worst = pickWorstStatus(worst, 'maintenance');

  const incCountRes = await pg.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt
     FROM public.status_incidents
     WHERE published = true
       AND kind = 'incident'
       AND $1 = ANY(affected_services)
       AND (started_at AT TIME ZONE 'UTC')::date = $2::date`,
    [serviceId, dayUtc],
  );

  await pg.query(
    `INSERT INTO public.status_daily_rollups (
       service_id, day_utc, total_checks, successful_checks, degraded_checks, failed_checks,
       avg_latency_ms, p95_latency_ms, max_latency_ms, worst_status, incident_count, updated_at
     )
     VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
     ON CONFLICT (service_id, day_utc) DO UPDATE SET
       total_checks = EXCLUDED.total_checks,
       successful_checks = EXCLUDED.successful_checks,
       degraded_checks = EXCLUDED.degraded_checks,
       failed_checks = EXCLUDED.failed_checks,
       avg_latency_ms = EXCLUDED.avg_latency_ms,
       p95_latency_ms = EXCLUDED.p95_latency_ms,
       max_latency_ms = EXCLUDED.max_latency_ms,
       worst_status = EXCLUDED.worst_status,
       incident_count = EXCLUDED.incident_count,
       updated_at = now()`,
    [
      serviceId,
      dayUtc,
      Number(row['total_checks']),
      Number(row['successful_checks']),
      Number(row['degraded_checks']),
      Number(row['failed_checks']),
      typeof row['avg_latency_ms'] === 'number' ? row['avg_latency_ms'] : null,
      typeof row['p95_latency_ms'] === 'number' ? row['p95_latency_ms'] : null,
      typeof row['max_latency_ms'] === 'number' ? row['max_latency_ms'] : null,
      worst,
      Number(incCountRes.rows[0]?.cnt ?? 0),
    ],
  );

  // Conservative factual auto-incident state machine (3 consecutive failures -> open; 2 successes -> resolve).
  const recent = await pg.query<{ status: ServiceAvailabilityStatus }>(
    `SELECT status
     FROM public.status_checks
     WHERE service_id = $1
     ORDER BY checked_at DESC
     LIMIT 3`,
    [serviceId],
  );
  const recentStatuses = recent.rows.map((r) => r.status);
  const sourceKey = `auto:${serviceId}`;

  const openInc = await pg.query<{ id: string }>(
    `SELECT id FROM public.status_incidents
     WHERE source_key = $1 AND status IN ('investigating', 'identified', 'monitoring')
     ORDER BY started_at DESC
     LIMIT 1`,
    [sourceKey],
  );
  const activeId = openInc.rows[0]?.id ?? null;

  const isConsecutiveFailure =
    recentStatuses.length === 3 &&
    recentStatuses.every((s) => s === 'partial_outage' || s === 'major_outage');
  const isConsecutiveRecovery =
    recentStatuses.length >= 2 && recentStatuses.slice(0, 2).every((s) => s === 'operational');

  if (!activeId && isConsecutiveFailure) {
    const svc = await pg.query<{ display_name: string }>(
      `SELECT display_name FROM public.status_services WHERE id = $1`,
      [serviceId],
    );
    const label = svc.rows[0]?.display_name ?? serviceId;
    const isMajor = recentStatuses.every((s) => s === 'major_outage');
    const created = await pg.query<{ id: string }>(
      `INSERT INTO public.status_incidents (
         kind, title, status, impact, affected_services, source_key, started_at, published, updated_at
       )
       VALUES ('incident', $1, 'investigating', $2, $3::text[], $4, now(), true, now())
       ON CONFLICT (source_key) DO UPDATE SET
         status = 'investigating',
         resolved_at = NULL,
         updated_at = now()
       RETURNING id`,
      [
        `${label} availability disruption`,
        isMajor ? 'major' : 'minor',
        [serviceId],
        `${sourceKey}:${dayUtc}`,
      ],
    );
    const incId = created.rows[0]?.id;
    if (incId) {
      await pg.query(
        `INSERT INTO public.status_incident_updates (incident_id, status, message, published_at)
         VALUES ($1, 'investigating', $2, now())`,
        [
          incId,
          `Automated monitoring detected 3 consecutive failed checks for ${label}. Investigation is underway.`,
        ],
      );
    }
  } else if (activeId && isConsecutiveRecovery) {
    await pg.query(
      `UPDATE public.status_incidents
       SET status = 'resolved', resolved_at = now(), updated_at = now()
       WHERE id = $1`,
      [activeId],
    );
    await pg.query(
      `INSERT INTO public.status_incident_updates (incident_id, status, message, published_at)
       VALUES ($1, 'resolved', $2, now())`,
      [
        activeId,
        'Automated monitoring confirmed consecutive successful checks. Service availability has recovered.',
      ],
    );
  }
}

/**
 * Registers keep-alive recording (`POST /internal/keepalive`), persistent monitoring ingestion
 * (`POST /internal/status/ingest`), safe public status snapshots (`GET /status/public`),
 * incident detail pages (`GET /status/incidents/:incidentId`), and RSS/Atom feeds.
 */
export function registerMonitoringRoutes(
  app: FastifyInstance,
  deps: MonitoringRouteDependencies,
): void {
  const siteUrl = (deps.publicSiteUrl ?? 'https://synclb.vercel.app').replace(/\/+$/, '');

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

  app.post('/internal/status/ingest', async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    if (!deps.keepaliveSecret) {
      throw new AppError(
        503,
        'KEEPALIVE_NOT_CONFIGURED',
        'KEEPALIVE_SECRET is not configured on the API server.',
      );
    }
    if (!matchesSecret(request.headers.authorization, deps.keepaliveSecret)) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Invalid monitoring ingestion credentials.');
    }
    if (!deps.postgresManager) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Direct PostgreSQL storage is not configured.',
      );
    }

    const parsed = ingestBatchSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid monitoring check batch payload.');
    }

    const touchedRollups = new Set<string>();
    let inserted = 0;
    const ingestStarted = performance.now();

    for (const check of parsed.data.checks) {
      const checkedAt = check.checkedAt ?? new Date().toISOString();
      const res = await deps.postgresManager.query(
        `INSERT INTO public.status_checks (
           service_id, execution_id, checked_at, status, http_status,
           latency_ms, source, region, failure_reason
         )
         VALUES ($1, $2, $3::timestamptz, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (service_id, execution_id) DO NOTHING`,
        [
          check.serviceId,
          check.executionId,
          checkedAt,
          check.status,
          check.httpStatus ?? null,
          check.latencyMs ?? null,
          check.source,
          check.region ?? null,
          check.failureReason ?? null,
        ],
      );
      if ((res.rowCount ?? 0) > 0) inserted += 1;
      touchedRollups.add(`${check.serviceId}|${checkedAt.slice(0, 10)}`);
    }

    for (const key of touchedRollups) {
      const sep = key.indexOf('|');
      const serviceId = key.slice(0, sep);
      const dayUtc = key.slice(sep + 1);
      await recomputeDailyRollupAndIncidents(deps.postgresManager, serviceId, dayUtc);
    }

    // Enforce bounded 30-day raw check retention after rollups are updated.
    await deps.postgresManager.query(
      `DELETE FROM public.status_checks WHERE checked_at < now() - interval '30 days'`,
    );

    const measuredIngestMs = performance.now() - ingestStarted;
    if (measuredIngestMs > 0) {
      deps.dbVerification?.recordSuccess(measuredIngestMs);
    }

    return {
      ok: true,
      received: parsed.data.checks.length,
      inserted,
      recordedAt: new Date().toISOString(),
    };
  });

  app.get('/status/public', async (request, reply) => {
    void reply.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    if (!deps.postgresManager) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Monitoring status storage is not configured.',
      );
    }

    const q = request.query as Record<string, unknown> | undefined;
    const range: StatusTimeRange = rangeQuerySchema.parse(q?.['range']);
    const rangeDays = rangeToDays(range);
    const rangeHours = rangeToHours(range);
    const now = new Date();

    const latencyQuery =
      range === '24h'
        ? deps.postgresManager.query<Record<string, unknown>>(
            `SELECT service_id, checked_at, latency_ms, status
             FROM (
               SELECT service_id, checked_at, latency_ms, status
               FROM public.status_checks
               WHERE service_id IN ('api', 'database')
                 AND latency_ms IS NOT NULL
                 AND checked_at >= now() - make_interval(hours => $1::int)
               ORDER BY checked_at DESC
               LIMIT 600
             ) recent
             ORDER BY checked_at ASC`,
            [rangeHours],
          )
        : range === '7d'
          ? deps.postgresManager.query<Record<string, unknown>>(
              `SELECT
                 service_id,
                 date_trunc('hour', checked_at) AS checked_at,
                 ROUND(AVG(latency_ms))::int AS latency_ms,
                 CASE
                   WHEN BOOL_OR(status = 'major_outage') THEN 'major_outage'
                   WHEN BOOL_OR(status = 'partial_outage') THEN 'partial_outage'
                   WHEN BOOL_OR(status = 'degraded') THEN 'degraded'
                   WHEN BOOL_OR(status = 'maintenance') THEN 'maintenance'
                   WHEN BOOL_OR(status = 'operational') THEN 'operational'
                   ELSE 'unknown'
                 END AS status
               FROM public.status_checks
               WHERE service_id IN ('api', 'database')
                 AND latency_ms IS NOT NULL
                 AND checked_at >= now() - make_interval(hours => $1::int)
               GROUP BY service_id, date_trunc('hour', checked_at)
               ORDER BY checked_at ASC`,
              [rangeHours],
            )
          : range === '30d'
            ? deps.postgresManager.query<Record<string, unknown>>(
                `SELECT
                   service_id,
                   to_timestamp(floor(extract(epoch from checked_at) / 21600) * 21600) AS checked_at,
                   ROUND(AVG(latency_ms))::int AS latency_ms,
                   CASE
                     WHEN BOOL_OR(status = 'major_outage') THEN 'major_outage'
                     WHEN BOOL_OR(status = 'partial_outage') THEN 'partial_outage'
                     WHEN BOOL_OR(status = 'degraded') THEN 'degraded'
                     WHEN BOOL_OR(status = 'maintenance') THEN 'maintenance'
                     WHEN BOOL_OR(status = 'operational') THEN 'operational'
                     ELSE 'unknown'
                   END AS status
                 FROM public.status_checks
                 WHERE service_id IN ('api', 'database')
                   AND latency_ms IS NOT NULL
                   AND checked_at >= now() - make_interval(hours => $1::int)
                 GROUP BY service_id, to_timestamp(floor(extract(epoch from checked_at) / 21600) * 21600)
                 ORDER BY checked_at ASC`,
                [rangeHours],
              )
            : deps.postgresManager.query<Record<string, unknown>>(
                `SELECT
                   service_id,
                   (day_utc::text || 'T12:00:00.000Z')::timestamptz AS checked_at,
                   avg_latency_ms AS latency_ms,
                   worst_status AS status
                 FROM public.status_daily_rollups
                 WHERE service_id IN ('api', 'database')
                   AND avg_latency_ms IS NOT NULL
                   AND day_utc >= (now() AT TIME ZONE 'UTC')::date - interval '90 days'
                 ORDER BY day_utc ASC`,
              );

    const started = performance.now();
    const [svcRes, latestRes, healthyRes, rollupRes, latencyRes, allIncidents] = await Promise.all([
      deps.postgresManager.query<Record<string, unknown>>(
        `SELECT id, display_name, service_group, description,
                check_interval_seconds, freshness_threshold_seconds
         FROM public.status_services
         WHERE is_public = true
         ORDER BY sort_order ASC`,
      ),
      deps.postgresManager.query<Record<string, unknown>>(
        `SELECT DISTINCT ON (service_id)
                service_id, status, latency_ms, checked_at
         FROM public.status_checks
         ORDER BY service_id, checked_at DESC`,
      ),
      deps.postgresManager.query<Record<string, unknown>>(
        `SELECT DISTINCT ON (service_id)
                service_id, checked_at
         FROM public.status_checks
         WHERE status IN ('operational', 'degraded')
         ORDER BY service_id, checked_at DESC`,
      ),
      deps.postgresManager.query<Record<string, unknown>>(
        `SELECT service_id, day_utc::text AS day_utc, total_checks, successful_checks,
                degraded_checks, failed_checks, avg_latency_ms, p95_latency_ms,
                worst_status, incident_count
         FROM public.status_daily_rollups
         WHERE day_utc >= (now() AT TIME ZONE 'UTC')::date - interval '90 days'
         ORDER BY day_utc ASC`,
      ),
      latencyQuery,
      fetchPublishedIncidents(deps.postgresManager, 40),
    ]);
    deps.dbVerification?.recordSuccess(performance.now() - started);

    const latestBySvc = new Map<string, Record<string, unknown>>();
    for (const r of latestRes.rows) latestBySvc.set(String(r['service_id']), r);

    const lastHealthyBySvc = new Map<string, string>();
    for (const r of healthyRes.rows) {
      lastHealthyBySvc.set(String(r['service_id']), toIso(r['checked_at']));
    }

    const rollupsBySvc = new Map<
      string,
      Map<
        string,
        {
          totalChecks: number;
          successfulChecks: number;
          degradedChecks: number;
          failedChecks: number;
          avgLatencyMs: number | null;
          p95LatencyMs: number | null;
          worstStatus: ServiceAvailabilityStatus;
          incidentCount: number;
        }
      >
    >();
    for (const r of rollupRes.rows) {
      const svcId = String(r['service_id']);
      const map = rollupsBySvc.get(svcId) ?? new Map();
      map.set(String(r['day_utc']), {
        totalChecks: Number(r['total_checks'] ?? 0),
        successfulChecks: Number(r['successful_checks'] ?? 0),
        degradedChecks: Number(r['degraded_checks'] ?? 0),
        failedChecks: Number(r['failed_checks'] ?? 0),
        avgLatencyMs: typeof r['avg_latency_ms'] === 'number' ? r['avg_latency_ms'] : null,
        p95LatencyMs: typeof r['p95_latency_ms'] === 'number' ? r['p95_latency_ms'] : null,
        worstStatus: r['worst_status'] as ServiceAvailabilityStatus,
        incidentCount: Number(r['incident_count'] ?? 0),
      });
      rollupsBySvc.set(svcId, map);
    }

    const activeIncidents = allIncidents.filter(
      (i) => i.kind === 'incident' && ACTIVE_INCIDENT_STATUSES.has(i.status),
    );
    const scheduledMaintenance = allIncidents.filter(
      (i) => i.kind === 'maintenance' && ACTIVE_MAINTENANCE_STATUSES.has(i.status),
    );
    const incidentHistory = allIncidents.filter(
      (i) => !ACTIVE_INCIDENT_STATUSES.has(i.status) && !ACTIVE_MAINTENANCE_STATUSES.has(i.status),
    );

    const services: PublicServiceStatus[] = svcRes.rows.map((svc) => {
      const id = String(svc['id']);
      const freshnessMs = Number(svc['freshness_threshold_seconds'] ?? 3600) * 1000;
      const latest = latestBySvc.get(id);
      const lastCheckedAt = latest ? toIso(latest['checked_at']) : null;
      const ageMs = lastCheckedAt ? now.getTime() - Date.parse(lastCheckedAt) : Infinity;
      const stale = ageMs > freshnessMs;
      const status: ServiceAvailabilityStatus =
        !latest || stale ? 'unknown' : (latest['status'] as ServiceAvailabilityStatus);

      const days = buildDailyWindow(rollupsBySvc.get(id) ?? new Map(), 90, now);
      const rangeSlice = days.slice(Math.max(0, days.length - rangeDays));
      let totalChecksInRange = 0;
      let availableWeighted = 0;
      for (const d of rangeSlice) {
        if (d.totalChecks > 0 && d.availabilityPercent !== null) {
          totalChecksInRange += d.totalChecks;
          availableWeighted += (d.availabilityPercent / 100) * d.totalChecks;
        }
      }

      return {
        id,
        displayName: String(svc['display_name']),
        group: svc['service_group'] === 'Application' ? 'Application' : 'Core platform',
        description: String(svc['description'] ?? ''),
        status,
        stale,
        lastCheckedAt,
        lastHealthyAt: lastHealthyBySvc.get(id) ?? null,
        latestLatencyMs:
          latest && typeof latest['latency_ms'] === 'number' ? latest['latency_ms'] : null,
        uptimePercent:
          totalChecksInRange > 0
            ? Math.round((availableWeighted / totalChecksInRange) * 10_000) / 100
            : null,
        totalChecksInRange,
        days,
      };
    });

    const apiLatencySeries: LatencyPoint[] = [];
    const dbLatencySeries: LatencyPoint[] = [];
    for (const r of latencyRes.rows) {
      const pt: LatencyPoint = {
        timestamp: toIso(r['checked_at']),
        latencyMs: Number(r['latency_ms']),
        status: r['status'] as ServiceAvailabilityStatus,
      };
      if (String(r['service_id']) === 'api') apiLatencySeries.push(pt);
      else if (String(r['service_id']) === 'database') dbLatencySeries.push(pt);
    }

    const apiLatencyValues = apiLatencySeries.map((p) => p.latencyMs);
    const apiSvc = services.find((s) => s.id === 'api');
    const dbSvc = services.find((s) => s.id === 'database');
    const sampledServices = services.filter((s) => s.totalChecksInRange > 0).length;
    const hasActiveMaintenance = scheduledMaintenance.some((m) => m.status === 'in_progress');
    const overall = deriveOverallStatus(services, hasActiveMaintenance);

    const snapshot: PublicStatusSnapshot = {
      generatedAt: now.toISOString(),
      range,
      overallStatus: overall.status,
      overallMessage: overall.message,
      hasMonitoringHistory: sampledServices > 0,
      monitoringCoverage: {
        source: 'Cloudflare Worker scheduled synthetic checks',
        regionScope: 'Single-region scheduler (global edge)',
        checkIntervalSeconds: 720,
        sampledServices,
        totalServices: services.length,
      },
      metrics: {
        apiAvailabilityPercent: apiSvc?.uptimePercent ?? null,
        apiMedianLatencyMs: computePercentile(apiLatencyValues, 50),
        apiP95LatencyMs: computePercentile(apiLatencyValues, 95),
        dbLatestLatencyMs: dbSvc?.latestLatencyMs ?? null,
      },
      services,
      apiLatencySeries,
      dbLatencySeries,
      activeIncidents,
      scheduledMaintenance,
      incidentHistory,
    };

    return snapshot;
  });

  app.get<{ Params: { incidentId: string } }>(
    '/status/incidents/:incidentId',
    async (request, reply) => {
      void reply.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
      if (!UUID_REGEX.test(request.params.incidentId)) {
        throw new AppError(404, 'INCIDENT_NOT_FOUND', 'Incident not found.');
      }
      if (!deps.postgresManager) {
        throw new AppError(
          503,
          'DATABASE_UNAVAILABLE',
          'Monitoring status storage is not configured.',
        );
      }

      const incRes = await deps.postgresManager.query<Record<string, unknown>>(
        `SELECT id, kind, title, status, impact, affected_services,
                started_at, resolved_at, scheduled_start_at, scheduled_end_at,
                postmortem_markdown, updated_at
         FROM public.status_incidents
         WHERE id = $1 AND published = true`,
        [request.params.incidentId],
      );
      const row = incRes.rows[0];
      if (!row) {
        throw new AppError(404, 'INCIDENT_NOT_FOUND', 'Incident not found.');
      }

      const updRes = await deps.postgresManager.query<Record<string, unknown>>(
        `SELECT id, status, message, published_at
         FROM public.status_incident_updates
         WHERE incident_id = $1
         ORDER BY published_at ASC`,
        [request.params.incidentId],
      );
      const updates = updRes.rows.map(mapUpdateRow);
      const map = new Map<string, PublicIncidentUpdate[]>([[String(row['id']), updates]]);
      const summary = mapIncidentSummary(row, map);

      const detail: PublicIncidentDetail = {
        ...summary,
        postmortemMarkdown:
          typeof row['postmortem_markdown'] === 'string' ? row['postmortem_markdown'] : null,
        updates,
      };
      return { incident: detail };
    },
  );

  app.get('/status/rss.xml', async (request, reply) => {
    if (!deps.postgresManager) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Monitoring status storage is not configured.',
      );
    }
    const items = await fetchPublishedIncidents(deps.postgresManager, 30);
    const updatedAt = items[0]?.updatedAt ?? new Date().toISOString();
    const xml = buildRssFeed({ siteUrl, updatedAt, items });
    const etag = computeFeedEtag(xml);

    void reply.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    void reply.header('ETag', etag);
    void reply.header('Last-Modified', new Date(updatedAt).toUTCString());
    if (request.headers['if-none-match'] === etag) {
      return reply.status(304).send();
    }
    return reply.type('application/rss+xml; charset=utf-8').send(xml);
  });

  app.get('/status/atom.xml', async (request, reply) => {
    if (!deps.postgresManager) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Monitoring status storage is not configured.',
      );
    }
    const items = await fetchPublishedIncidents(deps.postgresManager, 30);
    const updatedAt = items[0]?.updatedAt ?? new Date().toISOString();
    const xml = buildAtomFeed({ siteUrl, updatedAt, items });
    const etag = computeFeedEtag(xml);

    void reply.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    void reply.header('ETag', etag);
    void reply.header('Last-Modified', new Date(updatedAt).toUTCString());
    if (request.headers['if-none-match'] === etag) {
      return reply.status(304).send();
    }
    return reply.type('application/atom+xml; charset=utf-8').send(xml);
  });
}
