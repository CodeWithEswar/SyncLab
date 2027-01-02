import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import type { CausalityQueryExecutor } from '../modules/causality/routes.js';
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
    token: 'alice-caus-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-caus-token-12345678',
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

describe('@synclab/api causality inspection route', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, tenant isolation (404), honest not_enabled_live fallback, and maps real causal rows without fabricating legacy vectors', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Causality WS',
      slug: 'causality-ws',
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

    // Without DB -> honest not_enabled_live
    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
    });

    const unauth = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/causality?workspaceId=${ws.id}`,
    });
    expect(unauth.statusCode).toBe(401);

    const outsider = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/causality?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.carol.token}` },
    });
    expect(outsider.statusCode).toBe(404);

    const noDb = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/causality?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(noDb.statusCode).toBe(200);
    expect(noDb.json().storageStatus).toBe('not_enabled_live');
    await app.close();

    // With fake DB returning real + legacy rows
    const fakeDb: CausalityQueryExecutor = {
      query: async (sql: string) => {
        if (sql.includes('registered_replicas')) {
          return {
            rows: [
              {
                replica_id: 'dev-alpha',
                device_id: '00000000-0000-4000-8000-000000000d01',
                device_name: null,
                device_type: null,
                status: 'active',
                clock_schema_version: 1,
                created_at: '2027-01-01T00:00:00.000Z',
                retired_at: null,
              },
            ],
            rowCount: 1,
          } as never;
        }
        if (sql.includes('sync_operations')) {
          return {
            rows: [
              {
                operation_id: '00000000-0000-4000-8000-000000000e01',
                collection_id: '00000000-0000-4000-8000-000000000c01',
                collection_name: 'Inventory',
                record_id: 'item-1',
                device_id: '00000000-0000-4000-8000-000000000d01',
                replica_id: 'dev-alpha',
                operation_type: 'update',
                base_revision: 1,
                result_revision: 2,
                protocol_version: 1,
                clock_version: null, // legacy row must stay null!
                causal_context: null,
                status: 'applied',
                received_at: '2027-01-01T01:00:00.000Z',
                processed_at: '2027-01-01T01:00:01.000Z',
                error_code: null,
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
      causalityDb: fakeDb,
    });

    const live = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/causality?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(live.statusCode).toBe(200);
    const body = live.json();
    expect(body.storageStatus).toBe('live');
    expect(body.replicas).toHaveLength(1);
    expect(body.operations[0].clockVersion).toBeNull();
    expect(body.operations[0].causalContext).toBeNull();
    await app.close();

    // Wrapped { cause: { code: '42703' } } falls back cleanly without 500
    const legacyDb: CausalityQueryExecutor = {
      query: async (sql: string) => {
        if (sql.includes('so.causal_context')) {
          throw new Error('column missing', { cause: { code: '42703' } });
        }
        if (sql.includes('registered_replicas')) {
          throw new Error('table missing', { cause: { code: '42P01' } });
        }
        if (sql.includes('sync_operations')) {
          return {
            rows: [
              {
                operation_id: '00000000-0000-4000-8000-000000000e02',
                collection_id: '00000000-0000-4000-8000-000000000c01',
                collection_name: 'Inventory',
                record_id: 'item-2',
                device_id: null,
                replica_id: null,
                operation_type: 'create',
                base_revision: null,
                result_revision: 1,
                protocol_version: 1,
                clock_version: null,
                causal_context: null,
                status: 'applied',
                received_at: '2027-01-01T01:00:00.000Z',
                processed_at: null,
                error_code: null,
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
      causalityDb: legacyDb,
    });
    const fallbackRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/causality?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(fallbackRes.statusCode).toBe(200);
    expect(fallbackRes.json().operations).toHaveLength(1);
    expect(fallbackRes.json().operations[0].clockVersion).toBeNull();
  });
});
