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
    token: 'alice-cons-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-cons-token-12345678',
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

describe('@synclab/api Phase 20 consistency routes', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, hides non-member workspaces with 404, validates payloads, and returns honest 503 when PG storage is disabled', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Consistency Lab',
      slug: 'consistency-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000111',
    });

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
    });

    // Unauthenticated rejected
    const unauth = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/consistency/verify`,
      payload: { workspaceId: ws.id, comparisonMode: 'authoritative-replica-state' },
    });
    expect(unauth.statusCode).toBe(401);

    // Cross-tenant outsider concealed as 404
    const outsider = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/consistency/verify`,
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: { workspaceId: ws.id, comparisonMode: 'authoritative-replica-state' },
    });
    expect(outsider.statusCode).toBe(404);

    // Invalid comparison mode rejected with 400
    const badMode = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/consistency/verify`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, comparisonMode: 'invalid-mode' },
    });
    expect(badMode.statusCode).toBe(400);

    // Authorized member receives honest 503 when PG Phase 20 migration not enabled live
    const verify = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/consistency/verify`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, comparisonMode: 'authoritative-replica-state' },
    });
    expect(verify.statusCode).toBe(503);

    // Authorized read endpoints return empty honest lists
    const runs = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/consistency/runs?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(runs.statusCode).toBe(200);
    expect(runs.json().runs).toEqual([]);
  });
});
