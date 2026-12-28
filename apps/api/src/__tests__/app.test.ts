import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp, API_BODY_LIMIT_BYTES } from '../app.js';
import { loadApiConfig } from '../env.js';
import { AppError } from '../errors.js';

const testConfig = loadApiConfig({
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '4000',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: 'http://localhost:5173',
});

describe('@synclab/api HTTP foundation', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('GET /health returns liveness metadata, security headers, and generated request ID', async () => {
    app = await buildApp(testConfig);
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');

    const body = response.json<{
      status: string;
      service: string;
      version: string;
      uptimeSeconds: number;
      timestamp: string;
    }>();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('synclab-api');
    expect(typeof body.uptimeSeconds).toBe('number');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it('echoes valid incoming x-request-id and replaces unsafe values', async () => {
    app = await buildApp(testConfig);

    const safeRes = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'req_valid-12345' },
    });
    expect(safeRes.headers['x-request-id']).toBe('req_valid-12345');

    const unsafeRes = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'bad id with spaces;drop' },
    });
    expect(unsafeRes.headers['x-request-id']).not.toBe('bad id with spaces;drop');
    expect(unsafeRes.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('GET /ready reports runtime ready and accurately marks database as not_configured', async () => {
    app = await buildApp(testConfig);
    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      status: string;
      checks: Record<string, { status: string; required: boolean; detail: string }>;
    }>();
    expect(body.status).toBe('ready');
    expect(body.checks['runtime']?.status).toBe('ready');
    expect(body.checks['database']?.status).toBe('not_configured');
    expect(body.checks['database']?.required).toBe(false);
  });

  it('GET /ready returns 503 while shutting down', async () => {
    app = await buildApp(testConfig, { isShuttingDown: () => true });
    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    const body = response.json<{ status: string }>();
    expect(body.status).toBe('not_ready');
  });

  it('returns uniform 404 JSON error contract without stack traces', async () => {
    app = await buildApp(testConfig);
    const response = await app.inject({ method: 'GET', url: '/does-not-exist?token=secret' });

    expect(response.statusCode).toBe(404);
    const body = response.json<{ error: { code: string; message: string; requestId: string } }>();
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.message).not.toContain('secret');
    expect(body.error.requestId).toBe(response.headers['x-request-id']);
  });

  it('handles AppError and unexpected errors safely without leaking internals', async () => {
    app = await buildApp(testConfig);
    app.get('/test-app-error', async () => {
      throw new AppError(409, 'CONFLICT', 'Resource state conflict.');
    });
    app.get('/test-boom', async () => {
      throw new Error('SELECT * FROM private_secrets');
    });

    const appErrRes = await app.inject({ method: 'GET', url: '/test-app-error' });
    expect(appErrRes.statusCode).toBe(409);
    expect(appErrRes.json().error.code).toBe('CONFLICT');

    const boomRes = await app.inject({ method: 'GET', url: '/test-boom' });
    expect(boomRes.statusCode).toBe(500);
    const boomText = boomRes.body;
    expect(boomText).toContain('INTERNAL_SERVER_ERROR');
    expect(boomText).not.toContain('private_secrets');
    expect(boomText).not.toContain('stack');
  });

  it('enforces explicit CORS allowlist and rejects untrusted origins', async () => {
    app = await buildApp(testConfig);

    const allowed = await app.inject({
      method: 'OPTIONS',
      url: '/health',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'GET',
      },
    });
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const denied = await app.inject({
      method: 'OPTIONS',
      url: '/health',
      headers: {
        origin: 'https://evil.example.com',
        'access-control-request-method': 'GET',
      },
    });
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('enforces configured request body size limit', async () => {
    app = await buildApp(testConfig);
    app.post('/test-body', async () => ({ ok: true }));

    const oversized = JSON.stringify({ payload: 'x'.repeat(API_BODY_LIMIT_BYTES + 1024) });
    const response = await app.inject({
      method: 'POST',
      url: '/test-body',
      headers: { 'content-type': 'application/json' },
      payload: oversized,
    });

    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
