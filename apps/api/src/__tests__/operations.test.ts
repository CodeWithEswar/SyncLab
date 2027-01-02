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
    token: 'alice-ops-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-ops-token-12345678',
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

describe('@synclab/api Phase 27 operation inspector routes', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth & 404 concealment, redacts secrets, plans dead-letter recovery, and returns honest 503 on recover', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Ops Lab',
      slug: 'ops-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000271',
    });

    app = await buildApp(config, { tokenVerifier: createVerifier(), governanceRepository: gov });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/operations?workspaceId=${ws.id}`,
        })
      ).statusCode,
    ).toBe(401);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/v1/projects/${PROJECT_ID}/operations?workspaceId=${ws.id}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    const redact = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/operations/diagnostics/redact`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        workspaceId: ws.id,
        headers: { Authorization: 'Bearer secret', 'X-Request-Id': 'req-1' },
        payload: { token: 'abc', sku: 'SKU-1' },
      },
    });
    expect(redact.statusCode).toBe(200);
    expect(redact.json().headers.authorization).toBe('[REDACTED]');
    expect(redact.json().payload.token).toBe('[REDACTED]');
    expect(redact.json().payload.sku).toBe('SKU-1');

    const plan = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/operations/op_8f21/recovery-plan`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id, failureKind: 'unknown_outcome', hasReceiptLookup: true },
    });
    expect(plan.statusCode).toBe(200);
    expect(plan.json().eligibleActions).toContain('reconcile_receipt');

    const recover = await app.inject({
      method: 'POST',
      url: `/v1/projects/${PROJECT_ID}/operations/op_8f21/recover`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { workspaceId: ws.id },
    });
    expect(recover.statusCode).toBe(503);
  });

  it('reads authoritative public.sync_operations rows, aggregate counts, and filters when PostgreSQL is configured', async () => {
    const gov = new InMemoryGovernanceRepository();
    const ws = await gov.createWorkspace(USERS.alice.token, {
      name: 'Live Ops Lab',
      slug: 'live-ops-lab',
      description: null,
      type: 'team',
      actorId: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000272',
    });
    const project = await gov.createProject(USERS.alice.token, {
      workspaceId: ws.id,
      name: 'Offline Replica',
      slug: 'offline-replica',
      description: null,
      createdBy: USERS.alice.id,
      requestId: '00000000-0000-4000-8000-000000000273',
    });

    const queries: { text: string; values: readonly unknown[] | undefined }[] = [];
    const fakeDb = {
      query: async <T = Record<string, unknown>>(text: string, values?: readonly unknown[]) => {
        queries.push({ text, values });
        if (text.includes('GROUP BY status')) {
          return {
            rows: [
              { status: 'pending', count: 1 },
              { status: 'applied', count: 2 },
            ] as unknown as readonly T[],
            rowCount: 2,
          };
        }
        return {
          rows: [
            {
              operation_id: '00000000-0000-4000-8000-000000000f10',
              collection_id: '00000000-0000-4000-8000-000000000d10',
              collection_name: 'Inventory',
              collection_slug: 'inventory',
              record_id: '00000000-0000-4000-8000-000000000e10',
              device_id: '00000000-0000-4000-8000-000000000c10',
              operation_type: 'create',
              base_revision: null,
              result_revision: 1,
              protocol_version: 1,
              status: 'applied',
              payload_hash: 'a'.repeat(64),
              received_at: new Date('2026-12-31T09:00:00.000Z'),
              processed_at: new Date('2026-12-31T09:00:01.000Z'),
              error_code: null,
            },
          ] as unknown as readonly T[],
          rowCount: 1,
        };
      },
    };

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      operationsDb: fakeDb,
    });

    // Cross-tenant / unknown project UUID is concealed with 404 before querying DB.
    const unknownProject = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT_ID}/operations?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(unknownProject.statusCode).toBe(404);
    expect(queries.length).toBe(0);

    const liveRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/operations?workspaceId=${ws.id}&status=applied&limit=25`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(liveRes.statusCode).toBe(200);
    const body = liveRes.json();
    expect(body.storageStatus).toBe('live');
    expect(body.projectId).toBe(project.id);
    expect(body.counts).toEqual({ total: 3, pending: 1, applied: 2, conflicted: 0, rejected: 0 });
    expect(body.operations).toHaveLength(1);
    expect(body.operations[0]).toMatchObject({
      operationId: '00000000-0000-4000-8000-000000000f10',
      collectionName: 'Inventory',
      collectionSlug: 'inventory',
      operationType: 'create',
      resultRevision: 1,
      status: 'applied',
    });
    expect(body.operations[0]).not.toHaveProperty('payload');
    expect(queries[1]?.values).toEqual([ws.id, project.id, 'applied', 25]);

    const detailRes = await app.inject({
      method: 'GET',
      url: `/v1/projects/${project.id}/operations/00000000-0000-4000-8000-000000000f10?workspaceId=${ws.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().operation.operationId).toBe('00000000-0000-4000-8000-000000000f10');
    expect(detailRes.json().traceEvents.length).toBeGreaterThanOrEqual(2);
  });
});
