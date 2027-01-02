import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import type { CrdtQueryExecutor } from '../modules/crdt/routes.js';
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
    token: 'alice-crdt-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-crdt-token-12345678',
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

describe('@synclab/api CRDT inspection route', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, tenant isolation (404), honest not_enabled_live fallback, and preserves internal CRDT state', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'CRDT WS',
      slug: 'crdt-ws',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000111',
    });
    const project = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Inventory',
      slug: 'inventory',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000222',
    });

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
    });

    const unauth = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/crdt?workspaceId=${ws.id}`,
    });
    expect(unauth.statusCode).toBe(401);

    const outsider = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/crdt?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.carol.token}` },
    });
    expect(outsider.statusCode).toBe(404);
    const member = await gov.getMembership(USERS.alice.token, ws.id, USERS.alice.id);
    if (!member) throw new Error('Missing owner fixture.');
    const membership = vi
      .spyOn(gov, 'getMembership')
      .mockResolvedValueOnce({ ...member, role: 'viewer' });
    const viewer = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/crdt?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(viewer.statusCode).toBe(403);
    membership.mockRestore();

    const noDb = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/crdt?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(noDb.statusCode).toBe(200);
    expect(noDb.json().storageStatus).toBe('not_enabled_live');
    await app.close();

    const fakeDb: CrdtQueryExecutor = {
      query: async (sql: string) => {
        if (sql.includes('crdt_states')) {
          return {
            rows: [
              {
                record_id: '00000000-0000-4000-8000-000000000f01',
                crdt_type: 'g-counter',
                crdt_version: 1,
                state_format_version: 1,
                record_incarnation: 'inc-1',
                internal_state: { counts: { A: '10', B: '5' } },
                projected_value: '15',
                authoritative_revision: '4',
                updated_at: '2027-01-01T02:00:00.000Z',
              },
            ],
            rowCount: 1,
          } as never;
        }
        return { rows: [], rowCount: 0 } as never;
      },
    };

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      crdtDb: fakeDb,
    });

    const live = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/crdt?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(live.statusCode).toBe(200);
    const body = live.json();
    expect(body.storageStatus).toBe('live');
    expect(body.states).toHaveLength(1);
    expect(body.states[0].internalState).toEqual({ counts: { A: '10', B: '5' } });
    expect(body.states[0].projectedValue).toBe('15');
  });
});
