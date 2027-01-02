import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import { InMemoryGovernanceRepository } from '../modules/workspaces/memory-governance-repository.js';

const config = loadApiConfig({
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '4000',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: 'http://localhost:5173',
});

const USERS = {
  alice: {
    token: 'alice-obs-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-obs-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const PROJECT_ID = '00000000-0000-4000-8000-0000000000b1';

function createVerifier(): TokenVerifier {
  return {
    verifyAccessToken: async (token) => {
      const match = Object.values(USERS).find((u) => u.token === token);
      if (!match) return { ok: false, reason: 'invalid_token' };
      return {
        ok: true,
        identity: {
          userId: match.id,
          identityProvider: 'google',
          displayNameHint: match.name,
          avatarUrlHint: null,
          email: match.email,
        },
      };
    },
  };
}

describe('@synclab/api Phase 29 observability routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth & 404 concealment, serves metric registry & honest health, evaluates SLO and no-data alerts', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Obs Lab',
      slug: 'obs-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000291',
    });

    app = await buildApp(config, { tokenVerifier: createVerifier(), governanceRepository: gov });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/observability/metrics?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/observability/metrics?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const metrics = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/observability/metrics?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(metrics.statusCode).toBe(200);
    expect(metrics.json().collectorStatus).toBe('not-configured');
    expect(metrics.json().runtimeSource).toBe('fastify_process_local');
    expect(metrics.json().metricsSnapshot.seriesCount).toBeGreaterThanOrEqual(2);
    expect(metrics.json().apiRuntimeStats.totalRequests).toBeGreaterThanOrEqual(1);

    const health = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/observability/health?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(health.statusCode).toBe(200);
    expect(health.json().components[0].component).toBe('fastify-api');
    expect(health.json().components[0].status).toBe('healthy');
    expect(health.json().components[1].component).toBe('otel-collector');
    expect(health.json().components[1].status).toBe('not-configured');
    expect(health.json().components.length).toBeGreaterThanOrEqual(6);

    const slo = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/observability/objectives/evaluate`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, eligibleEvents: 10000, badEvents: 25, targetRatio: 0.995 },
    });
    expect(slo.statusCode).toBe(200);
    expect(slo.json().status).toBe('satisfied');
    expect(slo.json().remainingBadEvents).toBe(25);

    const alert = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/observability/alerts/evaluate`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, value: null, sampleCount: 0 },
    });
    expect(alert.statusCode).toBe(200);
    expect(alert.json().state).toBe('no-data');
  });
});
