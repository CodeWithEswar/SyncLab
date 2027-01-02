import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type {
  TokenVerifier,
  VerifiedIdentity,
} from '../modules/auth/authentication/token-verifier.js';

const TOKEN = 'alice-protocol-cap-token-123456';
const IDENTITY: VerifiedIdentity = {
  userId: '11111111-1111-4111-8111-111111111111',
  identityProvider: 'google',
  displayNameHint: 'Alice',
  avatarUrlHint: null,
  email: 'alice@example.test',
};

const verifier: TokenVerifier = {
  async verifyAccessToken(token: string) {
    return token === TOKEN
      ? { ok: true, identity: IDENTITY }
      : { ok: false, reason: 'invalid_token' };
  },
};

const IDS = {
  ws: '00000000-0000-4000-8000-0000000000a1',
  proj: '00000000-0000-4000-8000-0000000000b1',
  dev: '00000000-0000-4000-8000-0000000000c1',
  rec: '00000000-0000-4000-8000-0000000000e1',
} as const;

describe('Protocol API: compression & CRDT merge capabilities', () => {
  it('advertises all 10 capabilities, round-trips gzip compression, and merges CRDT states deterministically', async () => {
    const app = await buildApp(
      loadApiConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
      { tokenVerifier: verifier, governanceRepository: null, collectionRepository: null },
    );
    try {
      const capsRes = await app.inject({ method: 'GET', url: '/v1/protocol/capabilities' });
      expect(capsRes.statusCode).toBe(200);
      const capsBody = capsRes.json() as {
        implementedCapabilities: string[];
        plannedCapabilities: string[];
      };
      expect(capsBody.implementedCapabilities).toContain('crdt-operations');
      expect(capsBody.implementedCapabilities).toContain('compression');
      expect(capsBody.plannedCapabilities).toEqual([]);

      // Unauthenticated CRDT merge rejected
      const unauth = await app.inject({
        method: 'POST',
        url: '/v1/protocol/crdt/merge',
        payload: {},
      });
      expect(unauth.statusCode).toBe(401);

      // Authenticated gzip compress -> decompress round-trip
      const largePayload = {
        items: Array.from({ length: 60 }, (_, i) => ({
          id: i,
          label: 'synclab-compression-verification',
        })),
      };
      const compRes = await app.inject({
        method: 'POST',
        url: '/v1/protocol/compress',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: largePayload,
      });
      expect(compRes.statusCode).toBe(200);
      const compressed = compRes.json() as { encoding: string; originalBytes: number; compressedBytes: number };
      expect(compressed.encoding).toBe('gzip');
      expect(compressed.compressedBytes).toBeLessThan(compressed.originalBytes);

      const decompRes = await app.inject({
        method: 'POST',
        url: '/v1/protocol/decompress',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: compressed,
      });
      expect(decompRes.statusCode).toBe(200);
      expect((decompRes.json() as { value: unknown }).value).toEqual(largePayload);

      // Corrupt gzip rejected with 400
      const badDecomp = await app.inject({
        method: 'POST',
        url: '/v1/protocol/decompress',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: {
          encoding: 'gzip',
          dataBase64: 'bm90LWd6aXAtZGF0YQ==',
          originalBytes: 10,
          compressedBytes: 12,
        },
      });
      expect(badDecomp.statusCode).toBe(400);

      // Authenticated G-Counter merge (order-independent)
      const mergeRes = await app.inject({
        method: 'POST',
        url: '/v1/protocol/crdt/merge',
        headers: { authorization: `Bearer ${TOKEN}` },
        payload: {
          messageType: 'sync.crdt.merge',
          protocolVersion: 1,
          requestId: 'req-api-crdt-1',
          workspaceId: IDS.ws,
          projectId: IDS.proj,
          deviceId: IDS.dev,
          recordId: IDS.rec,
          crdtType: 'g-counter',
          crdtVersion: 1,
          localState: { counts: { 'dev-a': '4' } },
          remoteState: { counts: { 'dev-a': '2', 'dev-b': '7' } },
          createdAt: '2026-12-28T07:00:00.000Z',
        },
      });
      expect(mergeRes.statusCode).toBe(200);
      const merged = mergeRes.json() as {
        value: string;
        digestSha256: string;
        executed: boolean;
      };
      expect(merged.value).toBe('11');
      expect(merged.digestSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(merged.executed).toBe(false);
    } finally {
      await app.close();
    }
  });
});
