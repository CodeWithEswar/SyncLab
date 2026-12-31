import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import { InMemoryCollectionRepository } from '../modules/collections/memory-collection-repository.js';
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
    token: 'alice-col-token-1234567890',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  bob: {
    token: 'bob-col-token-123456789012',
    id: '00000000-0000-4000-8000-000000000bb2',
    email: 'bob@example.test',
    name: 'Bob Viewer',
  },
  carol: {
    token: 'carol-col-token-1234567890',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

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

describe('@synclab/api Phase 06 collections data foundation (in-memory repos)', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces tenant isolation, viewer read-only, archive/restore, and mass-assignment rejection', async () => {
    const gov = new InMemoryGovernanceRepository();
    const cols = new InMemoryCollectionRepository();
    for (const u of Object.values(USERS)) gov.seedUser(u.id, u.name);

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      collectionRepository: cols,
      profileRepository: null,
    });

    const wsRes = await app.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Data Lab', slug: 'data-lab', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    const projRes = await app.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/projects`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Sync Engine', slug: 'sync-engine' },
    });
    const projId = projRes.json().project.id as string;

    // Invite Bob as viewer
    const invRes = await app.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { email: USERS.bob.email, role: 'viewer' },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { token: invRes.json().inviteToken as string },
    });

    // Alice creates collection
    const created = await app.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/projects/${projId}/collections`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        name: 'Orders',
        slug: 'orders',
        schemaVersion: 1,
        conflictStrategy: 'manual',
        schemaDefinition: { type: 'object' },
      },
    });
    expect(created.statusCode).toBe(201);
    const colId = created.json().collection.id as string;

    // Duplicate slug rejected (409)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/workspaces/${wsId}/projects/${projId}/collections`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
          payload: { name: 'Orders Dup', slug: 'orders' },
        })
      ).statusCode,
    ).toBe(409);

    // Mass-assignment rejected (400)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/workspaces/${wsId}/projects/${projId}/collections`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
          payload: { name: 'Sneaky', slug: 'sneaky', workspaceId: 'evil' },
        })
      ).statusCode,
    ).toBe(400);

    // Viewer Bob can read, cannot create/archive/delete
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}/projects/${projId}/collections`,
          headers: { authorization: `Bearer ${USERS.bob.token}` },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/workspaces/${wsId}/projects/${projId}/collections`,
          headers: { authorization: `Bearer ${USERS.bob.token}` },
          payload: { name: 'Nope', slug: 'nope' },
        })
      ).statusCode,
    ).toBe(403);

    // Outsider Carol receives 404 (concealment)
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}/projects/${projId}/collections`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    // Archive, restore, delete by owner Alice
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/workspaces/${wsId}/projects/${projId}/collections/${colId}/archive`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).json().collection.archivedAt,
    ).not.toBeNull();

    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/workspaces/${wsId}/projects/${projId}/collections/${colId}/restore`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).json().collection.archivedAt,
    ).toBeNull();

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/v1/workspaces/${wsId}/projects/${projId}/collections/${colId}`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(204);
  });

  it('returns 503 DATABASE_UNAVAILABLE when PostgreSQL adapter is not configured', async () => {
    const gov = new InMemoryGovernanceRepository();
    gov.seedUser(USERS.alice.id, USERS.alice.name);
    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      collectionRepository: null,
      profileRepository: null,
    });

    const res = await app.inject({
      method: 'GET',
      url: '/v1/workspaces/any/projects/any/collections',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('DATABASE_UNAVAILABLE');
  });

  it('reports collections ready via user-JWT Supabase PostgREST while keeping postgres honest when DATABASE_URL is unset', async () => {
    const supabaseConfig = loadApiConfig({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '4000',
      LOG_LEVEL: 'silent',
      CORS_ORIGINS: 'http://localhost:5173',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
    });

    app = await buildApp(supabaseConfig, {
      tokenVerifier: createVerifier(),
      governanceRepository: new InMemoryGovernanceRepository(),
      profileRepository: null,
    });

    const readyRes = await app.inject({ method: 'GET', url: '/ready' });
    expect(readyRes.statusCode).toBe(200);
    const checks = readyRes.json().checks as Record<string, { status: string; detail: string }>;
    expect(checks['collections']?.status).toBe('ready');
    expect(checks['collections']?.detail).toContain('Supabase PostgREST');
    expect(checks['postgres']?.status).toBe('not_configured');
  });
});
