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
    token: 'alice-dataset-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-dataset-token-12345678',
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

describe('@synclab/api Phase 25 dataset & transaction routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth & tenant isolation, serves 7 domain templates, validates CSV imports, and returns honest 503 on live mutation', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Dataset Lab',
      slug: 'dataset-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000251',
    });

    app = await buildApp(config, { tokenVerifier: createVerifier(), governanceRepository: gov });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/datasets/templates?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/datasets/templates?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const templates = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/datasets/templates?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(templates.statusCode).toBe(200);
    expect(templates.json().templates.length).toBe(7);

    const csvOk = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/imports/validate`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, csv: 'sku,name\nSKU-01,"Router, Pro"' },
    });
    expect(csvOk.statusCode).toBe(200);
    expect(csvOk.json().rowCount).toBe(1);

    const csvProto = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/imports/validate`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, csv: '__proto__,name\nx,y' },
    });
    expect(csvProto.statusCode).toBe(200);
    expect(csvProto.json().ok).toBe(false);

    const invariants = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/invariants?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(invariants.statusCode).toBe(200);
    expect(invariants.json().supportedActions.length).toBe(11);

    const txMut = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/transactions`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id },
    });
    expect(txMut.statusCode).toBe(503);
  });
});
