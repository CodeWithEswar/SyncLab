import { afterEach, describe, expect, it, vi } from 'vitest';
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
    token: 'alice-dev-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-dev-token-12345678',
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

describe('@synclab/api Phase 21 device routes', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    vi.unstubAllGlobals();
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('checks project membership before using the scoped PostgREST registry and maps database quota errors', async () => {
    const gov = new InMemoryGovernanceRepository();
    const actor = USERS.alice;
    const ws = await gov.createWorkspace(actor.token, {
      name: 'Device lab',
      slug: 'lab',
      description: null,
      type: 'team',
      actorId: actor.id,
      requestId: crypto.randomUUID(),
    });
    const project = await gov.createProject(actor.token, {
      workspaceId: ws.id,
      name: 'Test project',
      slug: 'devices',
      description: null,
      createdBy: actor.id,
      requestId: crypto.randomUUID(),
    });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json([{ name: 'Test' }]))
      .mockResolvedValueOnce(
        Response.json({ code: 'PVD10', message: 'Device quota reached' }, { status: 400 }),
      );
    vi.stubGlobal('fetch', fetcher);
    app = await buildApp(
      {
        ...config,
        SUPABASE_URL: 'https://registry.example.test',
        SUPABASE_PUBLISHABLE_KEY: 'test-only',
      },
      { tokenVerifier: createVerifier(), governanceRepository: gov },
    );
    const headers = { authorization: 'Bearer ' + actor.token };
    const url = '/v1/projects/' + project.id + '/devices';
    const wrong = await app.inject({
      method: 'GET',
      headers,
      url: '/v1/projects/' + PROJECT_ID + '/devices?workspaceId=' + ws.id,
    });
    expect(wrong.statusCode).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
    const list = await app.inject({ method: 'GET', headers, url: url + '?workspaceId=' + ws.id });
    expect(list.statusCode).toBe(200);
    expect(list.json().devices).toEqual([{ name: 'Test' }]);
    const request = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(request.searchParams.get('workspace_id')).toBe('eq.' + ws.id);
    expect(request.searchParams.get('project_id')).toBe('eq.' + project.id);
    const denied = await app.inject({
      method: 'POST',
      headers,
      url,
      payload: { workspaceId: ws.id, displayName: 'Test', profile: 'desktop' },
    });
    expect(denied.statusCode).toBe(409);
  });

  it('enforces auth, conceals non-member workspaces with 404, validates profile, and stays honest on 503', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Device Lab',
      slug: 'device-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000211',
    });

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
    });

    const unauth = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/devices?workspaceId=${ws.id}`,
    });
    expect(unauth.statusCode).toBe(401);

    const outsider = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/devices?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.carol.token}` },
    });
    expect(outsider.statusCode).toBe(404);

    const badProfile = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/devices`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, displayName: 'Bad', profile: 'os-emulator' },
    });
    expect(badProfile.statusCode).toBe(400);

    const listOk = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/devices?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(listOk.statusCode).toBe(503);
    expect(listOk.json().devices).toBeUndefined();

    const createHonest503 = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/devices`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, displayName: 'Alpha', profile: 'desktop' },
    });
    expect(createHonest503.statusCode).toBe(503);
  });
});
