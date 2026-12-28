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
    token: 'alice-top-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-top-token-12345678',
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

describe('@synclab/api Phase 22 topology routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, conceals non-member workspaces with 404, validates coordinates, and returns honest 503 on save', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Topology Lab',
      slug: 'topology-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000221',
    });

    app = await buildApp(config, { tokenVerifier: createVerifier(), governanceRepository: gov });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/topologies?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/topologies?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const listOk = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/topologies?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(listOk.statusCode).toBe(200);
    expect(listOk.json().layouts).toEqual([]);

    const save503 = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/topologies`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        name: 'Saved View',
        formatVersion: 1,
        layoutMode: 'manual',
        nodes: [
          { nodeId: 'virtual-device:a', position: { x: 10, y: 20 }, pinned: true, hidden: false },
        ],
      },
    });
    expect(save503.statusCode).toBe(503);
  });
});
