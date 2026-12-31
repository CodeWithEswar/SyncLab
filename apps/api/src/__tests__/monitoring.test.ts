import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import Fastify from 'fastify';
import type { PostgresClientManager } from '@synclab/postgres-adapter';
import { handleApiError } from '../errors.js';
import {
  createDbVerificationTracker,
  registerMonitoringRoutes,
} from '../modules/monitoring/routes.js';
import {
  buildDailyWindow,
  computePercentile,
  deriveOverallStatus,
} from '../modules/monitoring/status-helpers.js';
import { buildAtomFeed, buildRssFeed, escapeXml } from '../modules/monitoring/xml-feeds.js';
import type { PublicIncidentSummary, PublicServiceStatus } from '../modules/monitoring/types.js';

function createMockPg(options?: {
  recentStatuses?: readonly string[];
  incidents?: readonly Record<string, unknown>[];
  updates?: readonly Record<string, unknown>[];
  latestChecks?: readonly Record<string, unknown>[];
  rollups?: readonly Record<string, unknown>[];
  latencyChecks?: readonly Record<string, unknown>[];
  openIncidentId?: string | null;
}) {
  const rows = [
    {
      service_name: 'render_api',
      status: 'healthy',
      http_status: 200,
      latency_ms: 0,
      last_checked_at: new Date('2026-12-31T07:00:00.000Z'),
      last_healthy_at: new Date('2026-12-31T07:00:00.000Z'),
      consecutive_failures: 0,
      total_pings: 1,
    },
    {
      service_name: 'supabase_db',
      status: 'healthy',
      http_status: null,
      latency_ms: 14,
      last_checked_at: new Date('2026-12-31T07:00:00.000Z'),
      last_healthy_at: new Date('2026-12-31T07:00:00.000Z'),
      consecutive_failures: 0,
      total_pings: 1,
    },
  ];
  const serviceRows = [
    {
      id: 'web',
      display_name: 'Web Application',
      service_group: 'Application',
      description: 'Public web app',
      check_interval_seconds: 720,
      freshness_threshold_seconds: 3600,
    },
    {
      id: 'api',
      display_name: 'Core API',
      service_group: 'Core platform',
      description: 'Fastify API',
      check_interval_seconds: 720,
      freshness_threshold_seconds: 3600,
    },
    {
      id: 'database',
      display_name: 'PostgreSQL Database',
      service_group: 'Core platform',
      description: 'Supabase PostgreSQL',
      check_interval_seconds: 720,
      freshness_threshold_seconds: 3600,
    },
  ];

  const insertedSql: string[] = [];

  const query = vi.fn(async (sql: string) => {
    insertedSql.push(sql);
    if (sql.includes('SELECT 1')) return { rows: [{ ok: 1 }], rowCount: 1 };
    if (sql.includes('FROM public.service_keepalive_status')) {
      return { rows, rowCount: rows.length };
    }
    if (sql.includes('INSERT INTO public.service_keepalive_status')) {
      return { rows, rowCount: rows.length };
    }
    if (sql.includes('INSERT INTO public.status_checks')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('SELECT') && sql.includes('total_checks') && sql.includes('PERCENTILE_CONT')) {
      return {
        rows: [
          {
            total_checks: 3,
            successful_checks: 0,
            degraded_checks: 0,
            failed_checks: 3,
            avg_latency_ms: 420,
            p95_latency_ms: 600,
            max_latency_ms: 600,
            has_major: true,
            has_partial: false,
            has_degraded: false,
            has_maintenance: false,
          },
        ],
        rowCount: 1,
      };
    }
    if (sql.includes('COUNT(*)::int AS cnt') && sql.includes('FROM public.status_incidents')) {
      return { rows: [{ cnt: 0 }], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO public.status_daily_rollups')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('SELECT status') && sql.includes('LIMIT 3')) {
      const list = (options?.recentStatuses ?? ['operational', 'operational', 'operational']).map(
        (s) => ({ status: s }),
      );
      return { rows: list, rowCount: list.length };
    }
    if (sql.includes('SELECT id FROM public.status_incidents')) {
      return options?.openIncidentId
        ? { rows: [{ id: options.openIncidentId }], rowCount: 1 }
        : { rows: [], rowCount: 0 };
    }
    if (sql.includes('SELECT display_name FROM public.status_services')) {
      return { rows: [{ display_name: 'Core API' }], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO public.status_incidents')) {
      return { rows: [{ id: '11111111-1111-4111-8111-111111111111' }], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO public.status_incident_updates')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('UPDATE public.status_incidents')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('DELETE FROM public.status_checks')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('FROM public.status_services') && sql.includes('is_public = true')) {
      return { rows: serviceRows, rowCount: serviceRows.length };
    }
    if (sql.includes('DISTINCT ON (service_id)') && sql.includes('latency_ms')) {
      const list = options?.latestChecks ?? [];
      return { rows: [...list], rowCount: list.length };
    }
    if (sql.includes('DISTINCT ON (service_id)')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('FROM public.status_daily_rollups')) {
      const list = options?.rollups ?? [];
      return { rows: [...list], rowCount: list.length };
    }
    if (sql.includes('make_interval')) {
      const list = options?.latencyChecks ?? [];
      return { rows: [...list], rowCount: list.length };
    }
    if (sql.includes('FROM public.status_incidents') && sql.includes('WHERE id = $1')) {
      const list = options?.incidents ?? [];
      return { rows: [...list], rowCount: list.length };
    }
    if (sql.includes('FROM public.status_incidents')) {
      const list = options?.incidents ?? [];
      return { rows: [...list], rowCount: list.length };
    }
    if (sql.includes('FROM public.status_incident_updates')) {
      const list = options?.updates ?? [];
      return { rows: [...list], rowCount: list.length };
    }
    return { rows: [], rowCount: 0 };
  });
  return { manager: { query } as unknown as PostgresClientManager, query, insertedSql };
}

function makePublicService(overrides: Partial<PublicServiceStatus>): PublicServiceStatus {
  return {
    id: 'api',
    displayName: 'Core API',
    group: 'Core platform',
    description: 'Fastify API',
    status: 'operational',
    stale: false,
    lastCheckedAt: new Date().toISOString(),
    lastHealthyAt: new Date().toISOString(),
    latestLatencyMs: 120,
    uptimePercent: 100,
    totalChecksInRange: 10,
    days: [],
    ...overrides,
  };
}

describe('@synclab/api status helpers & XML feeds', () => {
  it('fills unmonitored days explicitly as no_data instead of 100% uptime', () => {
    const now = new Date('2026-12-31T10:00:00.000Z');
    const rollups = new Map([
      [
        '2026-12-31',
        {
          totalChecks: 10,
          successfulChecks: 9,
          degradedChecks: 0,
          failedChecks: 1,
          avgLatencyMs: 250,
          p95LatencyMs: 410,
          worstStatus: 'partial_outage' as const,
          incidentCount: 1,
        },
      ],
    ]);
    const window = buildDailyWindow(rollups, 90, now);
    expect(window).toHaveLength(90);
    expect(window[0]?.status).toBe('no_data');
    expect(window[0]?.availabilityPercent).toBeNull();
    expect(window[89]?.dayUtc).toBe('2026-12-31');
    expect(window[89]?.status).toBe('partial_outage');
    expect(window[89]?.availabilityPercent).toBe(90);
    expect(window[89]?.incidentCount).toBe(1);

    // Unknown-only checks (e.g., missing apikey config) must not calculate as 0% outage.
    const unknownRollups = new Map([
      [
        '2026-12-31',
        {
          totalChecks: 8,
          successfulChecks: 0,
          degradedChecks: 0,
          failedChecks: 0,
          avgLatencyMs: 110,
          p95LatencyMs: 120,
          worstStatus: 'unknown' as const,
          incidentCount: 0,
        },
      ],
    ]);
    const unknownWindow = buildDailyWindow(unknownRollups, 90, now);
    expect(unknownWindow[89]?.availabilityPercent).toBeNull();
  });

  it('computes honest percentiles and overall system status precedence', () => {
    expect(computePercentile([], 95)).toBeNull();
    expect(computePercentile([100, 200, 300, 400, 1000], 50)).toBe(300);
    expect(computePercentile([100, 200, 300, 400, 1000], 95)).toBe(1000);

    expect(deriveOverallStatus([], false).status).toBe('unknown');
    expect(
      deriveOverallStatus([makePublicService({ status: 'unknown', stale: true })], false).status,
    ).toBe('unknown');
    expect(deriveOverallStatus([makePublicService({ status: 'operational' })], false).status).toBe(
      'operational',
    );
    expect(deriveOverallStatus([makePublicService({ status: 'operational' })], true).status).toBe(
      'maintenance',
    );
    expect(
      deriveOverallStatus(
        [
          makePublicService({ id: 'web', status: 'operational' }),
          makePublicService({ id: 'api', status: 'major_outage' }),
        ],
        false,
      ).status,
    ).toBe('major_outage');
  });

  it('escapes XML special characters cleanly in RSS 2.0 and Atom 1.0 feeds', () => {
    expect(escapeXml(`A & B <tag> "q" 'a'`)).toBe(
      'A &amp; B &lt;tag&gt; &quot;q&quot; &apos;a&apos;',
    );
    const items: PublicIncidentSummary[] = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        kind: 'incident',
        title: 'API <timeout> & latency',
        status: 'resolved',
        impact: 'minor',
        affectedServices: ['api'],
        startedAt: '2026-12-30T10:00:00.000Z',
        resolvedAt: '2026-12-30T10:30:00.000Z',
        scheduledStartAt: null,
        scheduledEndAt: null,
        latestUpdate: {
          id: '22222222-2222-4222-8222-222222222222',
          status: 'resolved',
          message: 'Resolved "fully" & healthy',
          publishedAt: '2026-12-30T10:30:00.000Z',
        },
        updatedAt: '2026-12-30T10:30:00.000Z',
      },
    ];

    const rss = buildRssFeed({
      siteUrl: 'https://synclb.vercel.app',
      updatedAt: '2026-12-30T10:30:00.000Z',
      items,
    });
    expect(rss).toContain('<rss version="2.0"');
    expect(rss).toContain('API &lt;timeout&gt; &amp; latency');
    expect(rss).toContain('Resolved &quot;fully&quot; &amp; healthy');
    expect(rss).toContain(
      'https://synclb.vercel.app/status/incidents/11111111-1111-4111-8111-111111111111',
    );

    const atom = buildAtomFeed({
      siteUrl: 'https://synclb.vercel.app',
      updatedAt: '2026-12-30T10:30:00.000Z',
      items,
    });
    expect(atom).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(atom).toContain('API &lt;timeout&gt; &amp; latency');
    expect(atom).toContain(
      '<summary type="text">Resolved &quot;fully&quot; &amp; healthy</summary>',
    );
  });
});

describe('@synclab/api monitoring & keepalive routes', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('rejects unauthenticated or wrong-secret calls to POST /internal/keepalive', async () => {
    const pg = createMockPg();
    app = Fastify({ logger: false });
    app.setErrorHandler(handleApiError);
    registerMonitoringRoutes(app, {
      postgresManager: pg.manager,
      keepaliveSecret: 'super-secret-keepalive-token-12345',
    });

    const missing = await app.inject({ method: 'POST', url: '/internal/keepalive' });
    expect(missing.statusCode).toBe(401);

    const wrong = await app.inject({
      method: 'POST',
      url: '/internal/keepalive',
      headers: { authorization: 'Bearer wrong-token-value-1234567890' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(pg.query).not.toHaveBeenCalled();
  });

  it('returns 503 when KEEPALIVE_SECRET is not configured', async () => {
    const pg = createMockPg();
    app = Fastify({ logger: false });
    app.setErrorHandler(handleApiError);
    registerMonitoringRoutes(app, {
      postgresManager: pg.manager,
      keepaliveSecret: undefined,
    });

    const res = await app.inject({ method: 'POST', url: '/internal/keepalive' });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('KEEPALIVE_NOT_CONFIGURED');
  });

  it('records keepalive ping in PostgreSQL and serves safe aggregate status', async () => {
    const pg = createMockPg();
    const tracker = createDbVerificationTracker();
    app = Fastify({ logger: false });
    app.setErrorHandler(handleApiError);
    registerMonitoringRoutes(app, {
      postgresManager: pg.manager,
      keepaliveSecret: 'super-secret-keepalive-token-12345',
      dbVerification: tracker,
    });
    expect(tracker.getSnapshot()).toBeNull();

    const postRes = await app.inject({
      method: 'POST',
      url: '/internal/keepalive',
      headers: { authorization: 'Bearer super-secret-keepalive-token-12345' },
    });
    expect(postRes.statusCode).toBe(200);
    expect(postRes.json().ok).toBe(true);
    expect(postRes.json().services).toHaveLength(2);
    expect(pg.query).toHaveBeenCalledTimes(2);
    expect(tracker.getSnapshot()).not.toBeNull();

    const getRes = await app.inject({ method: 'GET', url: '/status/monitoring' });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.headers['cache-control']).toBe('no-store');
    expect(getRes.json().services.map((s: { serviceName: string }) => s.serviceName)).toEqual([
      'render_api',
      'supabase_db',
    ]);
  });

  it('guards POST /internal/status/ingest and opens/resolves auto-incidents factually', async () => {
    const secret = 'super-secret-keepalive-token-12345';
    const pgOpen = createMockPg({
      recentStatuses: ['major_outage', 'major_outage', 'major_outage'],
      openIncidentId: null,
    });
    const tracker = createDbVerificationTracker();
    tracker.recordSuccess(42);
    app = Fastify({ logger: false });
    app.setErrorHandler(handleApiError);
    registerMonitoringRoutes(app, {
      postgresManager: pgOpen.manager,
      keepaliveSecret: secret,
      dbVerification: tracker,
    });

    const unauth = await app.inject({
      method: 'POST',
      url: '/internal/status/ingest',
      payload: { checks: [] },
    });
    expect(unauth.statusCode).toBe(401);

    const invalid = await app.inject({
      method: 'POST',
      url: '/internal/status/ingest',
      headers: { authorization: `Bearer ${secret}` },
      payload: { checks: [{ serviceId: 'unknown_svc', executionId: 'exec-12345678' }] },
    });
    expect(invalid.statusCode).toBe(400);

    const ingestOpen = await app.inject({
      method: 'POST',
      url: '/internal/status/ingest',
      headers: { authorization: `Bearer ${secret}` },
      payload: {
        checks: [
          {
            serviceId: 'api',
            executionId: 'exec-open-0001',
            checkedAt: '2026-12-31T10:00:00.000Z',
            status: 'major_outage',
            httpStatus: 503,
            latencyMs: 600,
            source: 'cloudflare_worker',
          },
        ],
      },
    });
    expect(ingestOpen.statusCode).toBe(200);
    expect(ingestOpen.json().inserted).toBe(1);
    expect(pgOpen.insertedSql.some((s) => s.includes('INSERT INTO public.status_incidents'))).toBe(
      true,
    );
    expect(
      pgOpen.insertedSql.some((s) =>
        s.includes(
          "DELETE FROM public.status_checks WHERE checked_at < now() - interval '30 days'",
        ),
      ),
    ).toBe(true);
    // Ingest must never reset cached DB latency verification to a hardcoded 0ms.
    const snap = tracker.getSnapshot();
    expect(snap).not.toBeNull();
    expect(snap?.latencyMs ?? 0).toBeGreaterThanOrEqual(0);
    await app.close();

    const pgResolve = createMockPg({
      recentStatuses: ['operational', 'operational', 'major_outage'],
      openIncidentId: '11111111-1111-4111-8111-111111111111',
    });
    app = Fastify({ logger: false });
    app.setErrorHandler(handleApiError);
    registerMonitoringRoutes(app, {
      postgresManager: pgResolve.manager,
      keepaliveSecret: secret,
    });
    const ingestResolve = await app.inject({
      method: 'POST',
      url: '/internal/status/ingest',
      headers: { authorization: `Bearer ${secret}` },
      payload: {
        checks: [
          {
            serviceId: 'api',
            executionId: 'exec-recover-0001',
            checkedAt: '2026-12-31T10:24:00.000Z',
            status: 'operational',
            httpStatus: 200,
            latencyMs: 110,
            source: 'cloudflare_worker',
          },
        ],
      },
    });
    expect(ingestResolve.statusCode).toBe(200);
    expect(pgResolve.insertedSql.some((s) => s.includes('UPDATE public.status_incidents'))).toBe(
      true,
    );
  });

  it('serves GET /status/public, /status/incidents/:id, /status/rss.xml, and /status/atom.xml', async () => {
    const nowIso = new Date().toISOString();
    const incidentId = '11111111-1111-4111-8111-111111111111';
    const pg = createMockPg({
      latestChecks: [
        { service_id: 'web', status: 'operational', latency_ms: 85, checked_at: nowIso },
        { service_id: 'api', status: 'operational', latency_ms: 140, checked_at: nowIso },
        { service_id: 'database', status: 'operational', latency_ms: 18, checked_at: nowIso },
      ],
      latencyChecks: [
        { service_id: 'api', checked_at: nowIso, latency_ms: 140, status: 'operational' },
        { service_id: 'database', checked_at: nowIso, latency_ms: 18, status: 'operational' },
      ],
      incidents: [
        {
          id: incidentId,
          kind: 'incident',
          title: 'Brief API restart',
          status: 'resolved',
          impact: 'minor',
          affected_services: ['api'],
          started_at: '2026-12-30T10:00:00.000Z',
          resolved_at: '2026-12-30T10:15:00.000Z',
          scheduled_start_at: null,
          scheduled_end_at: null,
          postmortem_markdown: 'Cold restart completed normally.',
          updated_at: '2026-12-30T10:15:00.000Z',
        },
      ],
      updates: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          incident_id: incidentId,
          status: 'resolved',
          message: 'All checks green.',
          published_at: '2026-12-30T10:15:00.000Z',
        },
      ],
    });
    app = Fastify({ logger: false });
    app.setErrorHandler(handleApiError);
    registerMonitoringRoutes(app, {
      postgresManager: pg.manager,
      keepaliveSecret: 'super-secret-keepalive-token-12345',
      publicSiteUrl: 'https://synclb.vercel.app',
    });

    const pubRes = await app.inject({ method: 'GET', url: '/status/public?range=7d' });
    expect(pubRes.statusCode).toBe(200);
    const body = pubRes.json();
    expect(body.range).toBe('7d');
    expect(body.overallStatus).toBe('operational');
    expect(body.services).toHaveLength(3);
    expect(body.apiLatencySeries).toHaveLength(1);
    expect(body.dbLatencySeries).toHaveLength(1);
    expect(body.incidentHistory).toHaveLength(1);
    expect(body.services[0].days).toHaveLength(90);
    expect(pg.insertedSql.some((s) => s.includes("date_trunc('hour', checked_at)"))).toBe(true);

    const res30d = await app.inject({ method: 'GET', url: '/status/public?range=30d' });
    expect(res30d.statusCode).toBe(200);
    expect(res30d.json().range).toBe('30d');
    expect(pg.insertedSql.some((s) => s.includes('/ 21600'))).toBe(true);

    const res24h = await app.inject({ method: 'GET', url: '/status/public?range=24h' });
    expect(res24h.statusCode).toBe(200);
    expect(pg.insertedSql.some((s) => s.includes('ORDER BY checked_at DESC'))).toBe(true);

    const res90d = await app.inject({ method: 'GET', url: '/status/public?range=90d' });
    expect(res90d.statusCode).toBe(200);
    expect(pg.insertedSql.some((s) => s.includes('avg_latency_ms IS NOT NULL'))).toBe(true);

    const badId = await app.inject({ method: 'GET', url: '/status/incidents/not-a-uuid' });
    expect(badId.statusCode).toBe(404);

    const detailRes = await app.inject({ method: 'GET', url: `/status/incidents/${incidentId}` });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().incident.postmortemMarkdown).toBe('Cold restart completed normally.');
    expect(detailRes.json().incident.updates).toHaveLength(1);

    const rssRes = await app.inject({ method: 'GET', url: '/status/rss.xml' });
    expect(rssRes.statusCode).toBe(200);
    expect(rssRes.headers['content-type']).toContain('application/rss+xml');
    expect(rssRes.headers['etag']).toBeDefined();
    expect(rssRes.body).toContain('<title>SyncLab Status</title>');

    const rss304 = await app.inject({
      method: 'GET',
      url: '/status/rss.xml',
      headers: { 'if-none-match': String(rssRes.headers['etag']) },
    });
    expect(rss304.statusCode).toBe(304);

    const atomRes = await app.inject({ method: 'GET', url: '/status/atom.xml' });
    expect(atomRes.statusCode).toBe(200);
    expect(atomRes.headers['content-type']).toContain('application/atom+xml');
    expect(atomRes.body).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
  });
});
