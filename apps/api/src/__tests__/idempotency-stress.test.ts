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
  RATE_LIMIT_MAX: '500',
  CORS_ORIGINS: 'http://localhost:5173',
});

const ALICE = {
  token: 'alice-idem-token-12345678',
  id: '00000000-0000-4000-8000-000000000aa1',
  email: 'alice@example.test',
  name: 'Alice Owner',
};
const IDS = {
  dev: '00000000-0000-4000-8000-0000000000c1',
  col: '00000000-0000-4000-8000-0000000000d1',
  rec: '00000000-0000-4000-8000-0000000000e1',
  op: '00000000-0000-4000-8000-0000000000f1',
  missingOp: '00000000-0000-4000-8000-0000000000f9',
  batch: '00000000-0000-4000-8000-000000000101',
} as const;

function createVerifier(): TokenVerifier {
  return {
    verifyAccessToken: async (token) => {
      if (token !== ALICE.token) return { ok: false, reason: 'invalid_token' };
      return {
        ok: true,
        identity: {
          userId: ALICE.id,
          identityProvider: 'google',
          displayNameHint: ALICE.name,
          avatarUrlHint: null,
          email: ALICE.email,
        },
      };
    },
  };
}

describe('@synclab/api Phase 13 concurrent duplicate stress & receipt lookup', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('processes 50 simultaneous duplicate push requests with exactly 1 authoritative effect, 1 receipt, and 1 change-log entry', async () => {
    const gov = new InMemoryGovernanceRepository();
    gov.seedUser(ALICE.id, ALICE.name);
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
      headers: { authorization: `Bearer ${ALICE.token}` },
      payload: { name: 'Idem Lab', slug: 'idem-lab', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    const projRes = await app.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/projects`,
      headers: { authorization: `Bearer ${ALICE.token}` },
      payload: { name: 'Ledger', slug: 'ledger' },
    });
    const projId = projRes.json().project.id as string;

    const makeBody = (idx: number) => ({
      messageType: 'sync.push.request',
      protocolVersion: PROTOCOL_VERSION,
      requestId: `req-stress-${String(idx).padStart(3, '0')}`,
      batchId: IDS.batch,
      workspaceId: wsId,
      projectId: projId,
      deviceId: IDS.dev,
      operations: [
        {
          protocolVersion: PROTOCOL_VERSION,
          operationId: IDS.op,
          workspaceId: wsId,
          projectId: projId,
          deviceId: IDS.dev,
          collectionId: IDS.col,
          recordId: IDS.rec,
          operation: { type: 'create', payload: { debit: 1000 } },
          baseRevision: null,
          schemaVersion: 1,
          createdAt: '2026-12-28T12:00:00.000Z',
        },
      ],
    });

    const instance = app;
    for (const concurrency of [2, 10, 50]) {
      const responses = await Promise.all(
        Array.from({ length: concurrency }, (_, i) =>
          instance.inject({
            method: 'POST',
            url: '/v1/sync/push',
            headers: { authorization: `Bearer ${ALICE.token}` },
            payload: makeBody(i),
          }),
        ),
      );
      expect(responses.every((r) => r.statusCode === 200)).toBe(true);
      const statuses = responses.map((r) => r.json().results[0].status as string);
      expect(statuses.every((s) => s === 'applied' || s === 'duplicate')).toBe(true);
    }

    const receipts = await syncService.listReceipts(wsId, projId, 50);
    const logs = await syncService.listChangeLog(wsId, projId, '0', 50);
    expect(receipts).toHaveLength(1);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.recordRevision).toBe('1');

    // Authorized receipt lookup distinguishes found vs missing-uncertain
    const lookupRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/receipts/lookup',
      headers: { authorization: `Bearer ${ALICE.token}` },
      payload: {
        workspaceId: wsId,
        projectId: projId,
        operationIds: [IDS.op, IDS.missingOp],
      },
    });
    expect(lookupRes.statusCode).toBe(200);
    const body = lookupRes.json();
    expect(body.results).toHaveLength(2);
    expect(body.results[0].status).toBe('applied');
    expect(body.results[1].status).toBe('not_found_uncertain');

    // Retention dry-run never deletes receipts
    const dryRunRes = await app.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/projects/${projId}/sync/retention/dry-run`,
      headers: { authorization: `Bearer ${ALICE.token}` },
    });
    expect(dryRunRes.statusCode).toBe(200);
    expect(dryRunRes.json().dryRunOnly).toBe(true);
    expect(await syncService.listReceipts(wsId, projId, 50)).toHaveLength(1);
  });
});
