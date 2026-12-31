import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import Fastify from 'fastify';
import type { PostgresClientManager } from '@synclab/postgres-adapter';
import { handleApiError } from '../errors.js';
import {
  createDbVerificationTracker,
  registerMonitoringRoutes,
} from '../modules/monitoring/routes.js';

function createMockPg() {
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
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('SELECT 1')) return { rows: [{ ok: 1 }], rowCount: 1 };
    return { rows, rowCount: rows.length };
  });
  return { manager: { query } as unknown as PostgresClientManager, query };
}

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
});
