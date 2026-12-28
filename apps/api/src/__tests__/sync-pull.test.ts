import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { PROTOCOL_VERSION, formatScopedCursor } from '@synclab/protocol';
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
    token: 'alice-pull-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-pull-token-12345678',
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
  batch1: '00000000-0000-4000-8000-000000000101',
  otherWs: '00000000-0000-4000-8000-000000000999',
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

describe('@synclab/api Phase 12 pull, bootstrap & checkpoint endpoints', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('supports incremental pull, snapshot bootstrap, monotonic checkpoint ack, cross-tenant cursor rejection, and expired cursor resync', async () => {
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
      payload: { name: 'Pull Lab', slug: 'pull-lab', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    const projRes = await app.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/projects`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'BiDir Engine', slug: 'bidir-engine' },
    });
    const projId = projRes.json().project.id as string;

    // Seed one authoritative record via push
    await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'sync.push.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-seed-push-1',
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
            operation: { type: 'create', payload: { item: 'Oats', qty: 42 } },
            baseRevision: null,
            schemaVersion: 1,
            createdAt: '2026-12-28T10:00:00.000Z',
          },
        ],
      },
    });

    // 1. Outsider Carol denied cleanly (404 conceal)
    const carolPull = await app.inject({
      method: 'POST',
      url: '/v1/sync/pull',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: {
        messageType: 'sync.pull.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-carol-pull',
        workspaceId: wsId,
        projectId: projId,
        deviceId: IDS.dev,
        streamId: 'default',
        cursor: null,
        limit: 50,
      },
    });
    expect(carolPull.statusCode).toBe(404);

    // 2. Cross-tenant cursor rejected with 409 sync.resync.required
    const badCursor = await app.inject({
      method: 'POST',
      url: '/v1/sync/pull',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'sync.pull.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-bad-cursor',
        workspaceId: wsId,
        projectId: projId,
        deviceId: IDS.dev,
        streamId: 'default',
        cursor: formatScopedCursor(IDS.otherWs, projId, '0'),
        limit: 50,
      },
    });
    expect(badCursor.statusCode).toBe(409);
    expect(badCursor.json().messageType).toBe('sync.resync.required');

    // 3. Valid incremental pull returns change #1
    const okPull = await app.inject({
      method: 'POST',
      url: '/v1/sync/pull',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'sync.pull.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-ok-pull-1',
        workspaceId: wsId,
        projectId: projId,
        deviceId: IDS.dev,
        streamId: 'default',
        cursor: null,
        limit: 50,
      },
    });
    expect(okPull.statusCode).toBe(200);
    expect(okPull.json().changes).toHaveLength(1);
    expect(okPull.json().nextCursor).toBe(formatScopedCursor(wsId, projId, '1'));

    // 4. Snapshot bootstrap returns consistent boundary & record
    const bootRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/bootstrap',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'sync.snapshot.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-boot-1',
        workspaceId: wsId,
        projectId: projId,
        deviceId: IDS.dev,
        streamId: 'default',
        limit: 50,
      },
    });
    expect(bootRes.statusCode).toBe(200);
    expect(bootRes.json().manifest.boundaryCursor).toBe(formatScopedCursor(wsId, projId, '1'));
    expect(bootRes.json().records).toHaveLength(1);

    // 5. Checkpoint ack succeeds
    const cpRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/checkpoint',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'sync.checkpoint.ack',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-cp-1',
        workspaceId: wsId,
        projectId: projId,
        deviceId: IDS.dev,
        streamId: 'default',
        appliedCursor: formatScopedCursor(wsId, projId, '1'),
      },
    });
    expect(cpRes.statusCode).toBe(200);

    // 6. Expired cursor returns 410 sync.resync.required (CURSOR_EXPIRED)
    syncService.setMinRetainedSequence(wsId, projId, 5n);
    const expired = await app.inject({
      method: 'POST',
      url: '/v1/sync/pull',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'sync.pull.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-expired-1',
        workspaceId: wsId,
        projectId: projId,
        deviceId: IDS.dev,
        streamId: 'default',
        cursor: formatScopedCursor(wsId, projId, '1'),
        limit: 50,
      },
    });
    expect(expired.statusCode).toBe(410);
    expect(expired.json().reason).toBe('CURSOR_EXPIRED');
  });
});
