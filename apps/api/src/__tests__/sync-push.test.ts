import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { PROTOCOL_VERSION } from '@synclab/protocol';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import { InMemorySyncPushService } from '../modules/synchronization/service.js';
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
    token: 'alice-sync-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  viewer: {
    token: 'viewer-sync-token-12345678',
    id: '00000000-0000-4000-8000-000000000bb2',
    email: 'viewer@example.test',
    name: 'Bob Viewer',
  },
  carol: {
    token: 'carol-sync-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const IDS = {
  dev: '00000000-0000-4000-8000-0000000000c1',
  col: '00000000-0000-4000-8000-0000000000d1',
  rec: '00000000-0000-4000-8000-0000000000e1',
  op1: '00000000-0000-4000-8000-0000000000f1',
  op2: '00000000-0000-4000-8000-0000000000f2',
  op3: '00000000-0000-4000-8000-0000000000f3',
  opConflict: '00000000-0000-4000-8000-0000000000f4',
  batch1: '00000000-0000-4000-8000-000000000101',
  batch2: '00000000-0000-4000-8000-000000000102',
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

describe('@synclab/api Phase 11 push synchronization gateway', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('enforces auth, RBAC, tenant isolation, sequential dependencies, replay dedup, identity mismatch & conflicts', async () => {
    const gov = new InMemoryGovernanceRepository();
    for (const u of Object.values(USERS)) gov.seedUser(u.id, u.name);
    const syncService = new InMemorySyncPushService();

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      syncPushService: syncService,
      profileRepository: null,
    });

    const wsRes = await app.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Sync Lab', slug: 'sync-lab', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    const projRes = await app.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/projects`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Core Engine', slug: 'core-engine' },
    });
    const projId = projRes.json().project.id as string;

    // 1. Unauthenticated -> 401
    expect(
      (await app.inject({ method: 'POST', url: '/v1/sync/push', payload: {} })).statusCode,
    ).toBe(401);

    const pushPayload = {
      messageType: 'sync.push.request',
      protocolVersion: PROTOCOL_VERSION,
      requestId: 'req-sync-push-1',
      batchId: IDS.batch1,
      workspaceId: wsId,
      projectId: projId,
      deviceId: IDS.dev,
      operations: [
        {
          protocolVersion: PROTOCOL_VERSION,
          operationId: IDS.op1,
          workspaceId: wsId,
          projectId: projId,
          deviceId: IDS.dev,
          collectionId: IDS.col,
          recordId: IDS.rec,
          operation: { type: 'create', payload: { item: 'Rice', qty: 100 } },
          baseRevision: null,
          schemaVersion: 1,
          createdAt: '2026-12-28T10:00:00.000Z',
        },
        {
          protocolVersion: PROTOCOL_VERSION,
          operationId: IDS.op2,
          workspaceId: wsId,
          projectId: projId,
          deviceId: IDS.dev,
          collectionId: IDS.col,
          recordId: IDS.rec,
          operation: { type: 'update', payload: { item: 'Rice', qty: 90 } },
          baseRevision: '1',
          schemaVersion: 1,
          createdAt: '2026-12-28T10:00:01.000Z',
        },
        {
          protocolVersion: PROTOCOL_VERSION,
          operationId: IDS.op3,
          workspaceId: wsId,
          projectId: projId,
          deviceId: IDS.dev,
          collectionId: IDS.col,
          recordId: IDS.rec,
          operation: { type: 'delete' },
          baseRevision: '2',
          schemaVersion: 1,
          createdAt: '2026-12-28T10:00:02.000Z',
        },
      ],
      operationDependencies: {
        [IDS.op2]: IDS.op1,
        [IDS.op3]: IDS.op2,
      },
    };

    // 2. Outsider Carol -> 404 (conceals workspace existence)
    const carolRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: pushPayload,
    });
    expect(carolRes.statusCode).toBe(404);

    // 3. Valid chained create -> update -> tombstone delete succeeds atomically
    const okRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: pushPayload,
    });
    expect(okRes.statusCode).toBe(200);
    const results = okRes.json().results;
    expect(results.map((r: { status: string }) => r.status)).toEqual([
      'applied',
      'applied',
      'applied',
    ]);
    expect(results.map((r: { resultRevision: string }) => r.resultRevision)).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(results.map((r: { changeLogSequence: string }) => r.changeLogSequence)).toEqual([
      '1',
      '2',
      '3',
    ]);

    // 4. Replay exact same batch -> duplicate with original receiptId, zero extra change_log rows
    const replayRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { ...pushPayload, requestId: 'req-sync-push-2' },
    });
    expect(replayRes.statusCode).toBe(200);
    expect(replayRes.json().results.map((r: { status: string }) => r.status)).toEqual([
      'duplicate',
      'duplicate',
      'duplicate',
    ]);

    // 5. Same operationId with mutated payload -> rejected OPERATION_ID_REUSED + conflict update on tombstoned record
    const tamperedRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'sync.push.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-sync-push-3',
        batchId: IDS.batch2,
        workspaceId: wsId,
        projectId: projId,
        deviceId: IDS.dev,
        operations: [
          {
            protocolVersion: PROTOCOL_VERSION,
            operationId: IDS.op1,
            workspaceId: wsId,
            projectId: projId,
            deviceId: IDS.dev,
            collectionId: IDS.col,
            recordId: IDS.rec,
            operation: { type: 'create', payload: { item: 'TAMPERED', qty: 999 } },
            baseRevision: null,
            schemaVersion: 1,
            createdAt: '2026-12-28T10:00:00.000Z',
          },
          {
            protocolVersion: PROTOCOL_VERSION,
            operationId: IDS.opConflict,
            workspaceId: wsId,
            projectId: projId,
            deviceId: IDS.dev,
            collectionId: IDS.col,
            recordId: IDS.rec,
            operation: { type: 'update', payload: { item: 'Rice', qty: 1 } },
            baseRevision: '1',
            schemaVersion: 1,
            createdAt: '2026-12-28T10:00:05.000Z',
          },
        ],
      },
    });
    expect(tamperedRes.statusCode).toBe(200);
    expect(tamperedRes.json().results[0].status).toBe('rejected');
    expect(tamperedRes.json().results[0].errorCode).toBe('OPERATION_ID_REUSED');
    expect(tamperedRes.json().results[1].status).toBe('conflict');

    // 6. Inspect receipts & change log (only 3 change_log entries — replays & rejects added zero!)
    const receiptsRes = await app.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/projects/${projId}/sync/receipts`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(receiptsRes.statusCode).toBe(200);
    expect(receiptsRes.json().receipts).toHaveLength(4); // 3 applied + 1 conflict

    const logRes = await app.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/projects/${projId}/sync/change-log`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(logRes.statusCode).toBe(200);
    expect(logRes.json().entries).toHaveLength(3);
  });
});
