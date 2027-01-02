import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { PROTOCOL_VERSION } from '@synclab/protocol';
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
    token: 'alice-proto-token-12345678',
    id: '00000000-0000-4000-8000-000000000aa1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  carol: {
    token: 'carol-proto-token-12345678',
    id: '00000000-0000-4000-8000-000000000cc3',
    email: 'carol@example.test',
    name: 'Carol Outsider',
  },
} as const;

const IDS = {
  proj: '00000000-0000-4000-8000-0000000000b1',
  dev: '00000000-0000-4000-8000-0000000000c1',
  col: '00000000-0000-4000-8000-0000000000d1',
  rec: '00000000-0000-4000-8000-0000000000e1',
  op: '00000000-0000-4000-8000-0000000000f1',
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

describe('@synclab/api Phase 08 protocol validation gateway', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('reports only implemented capabilities honestly on GET /v1/protocol/capabilities', async () => {
    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: null,
      profileRepository: null,
    });
    const res = await app.inject({ method: 'GET', url: '/v1/protocol/capabilities' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(body.implementedCapabilities).toEqual([
      'protocol-validation',
      'operation-fingerprints',
      'push-batch',
      'incremental-pull',
      'checkpoint-acknowledgement',
      'tombstones',
      'conflict-reporting',
      'manual-conflict-resolution',
      'crdt-operations',
      'compression',
    ]);
  });

  it('negotiates handshake, rejects unsupported versions, and conceals non-member workspaces', async () => {
    const gov = new InMemoryGovernanceRepository();
    for (const u of Object.values(USERS)) gov.seedUser(u.id, u.name);

    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: gov,
      profileRepository: null,
    });

    const wsRes = await app.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Proto Lab', slug: 'proto-lab', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    // Unauthenticated rejected (401)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/protocol/handshake',
          payload: {},
        })
      ).statusCode,
    ).toBe(401);

    // Unsupported version rejected (400)
    const badVer = await app.inject({
      method: 'POST',
      url: '/v1/protocol/handshake',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'handshake.request',
        protocolVersion: 99,
        requestId: 'req-bad-ver',
        deviceId: IDS.dev,
        projectId: IDS.proj,
        supportedVersions: [99],
        capabilities: [],
      },
    });
    expect(badVer.statusCode).toBe(400);
    expect(badVer.json().error.code).toBe('PROTOCOL_VERSION_UNSUPPORTED');

    // Non-member Carol receives 404 (concealment)
    const outsider = await app.inject({
      method: 'POST',
      url: '/v1/protocol/handshake',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: {
        messageType: 'handshake.request',
        protocolVersion: 1,
        requestId: 'req-outsider',
        deviceId: IDS.dev,
        workspaceId: wsId,
        projectId: IDS.proj,
        supportedVersions: [1],
        capabilities: ['protocol-validation'],
      },
    });
    expect(outsider.statusCode).toBe(404);

    // Alice succeeds cleanly
    const ok = await app.inject({
      method: 'POST',
      url: '/v1/protocol/handshake',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        messageType: 'handshake.request',
        protocolVersion: 1,
        requestId: 'req-alice-1',
        deviceId: IDS.dev,
        workspaceId: wsId,
        projectId: IDS.proj,
        supportedVersions: [1],
        capabilities: ['protocol-validation'],
      },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().selectedVersion).toBe(1);
    expect(ok.json().executed).toBeUndefined();

    // Validation endpoint computes real SHA-256 fingerprint & never executes mutations
    const valRes = await app.inject({
      method: 'POST',
      url: '/v1/protocol/validate',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        protocolVersion: 1,
        operationId: IDS.op,
        workspaceId: wsId,
        projectId: IDS.proj,
        deviceId: IDS.dev,
        collectionId: IDS.col,
        recordId: IDS.rec,
        operation: { type: 'update', payload: { product: 'Rice', qty: 80 } },
        baseRevision: '5',
        schemaVersion: 1,
        createdAt: '2026-12-28T07:00:00.000Z',
      },
    });
    expect(valRes.statusCode).toBe(200);
    const valBody = valRes.json();
    expect(valBody.valid).toBe(true);
    expect(valBody.authorized).toBe(true);
    expect(valBody.executed).toBe(false);
    expect(valBody.fingerprint).toMatch(/^[a-f0-9]{64}$/);
  });
});
