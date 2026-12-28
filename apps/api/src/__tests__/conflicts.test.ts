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
    token: 'alice-conflict-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-conflict-token-12345678',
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

describe('@synclab/api Phase 26 conflict inspection routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth & 404 concealment, runs read-only comparison & bulk preview, and returns honest 503 on execute', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Conflict Lab',
      slug: 'conflict-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000261',
    });

    app = await buildApp(config, { tokenVerifier: createVerifier(), governanceRepository: gov });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/conflicts?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/conflicts?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const cmp = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/conflicts/compare`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        conflictId: 'CF-0082',
        base: { status: 'available', revision: 'v11', payload: { status: 'Pending' } },
        local: { status: 'available', revision: 'v12-l', payload: { status: 'In progress' } },
        remote: { status: 'available', revision: 'v12', payload: { status: 'Completed' } },
        currentAuthoritativeRevision: 'v12',
      },
    });
    expect(cmp.statusCode).toBe(200);
    expect(cmp.json().requiresManualDecision).toBe(true);

    const bulk = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/conflicts/bulk/preview`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        candidates: [
          {
            conflictId: 'c1',
            recordId: 'r1',
            domainType: 'tasks',
            expectedRevision: 'v2',
            currentRevision: 'v2',
            completeness: 'complete',
            authorized: true,
            requiresManualDecision: false,
          },
        ],
      },
    });
    expect(bulk.statusCode).toBe(200);
    expect(bulk.json().eligibleCount).toBe(1);

    const exec = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/conflicts/bulk/execute`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id },
    });
    expect(exec.statusCode).toBe(503);
  });
});
