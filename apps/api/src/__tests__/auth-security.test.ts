import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type { TokenVerifier } from '../modules/auth/authentication/token-verifier.js';
import type { ProfileRecord, ProfileRepository } from '../modules/profiles/profile-repository.js';
import type {
  SecurityEventInput,
  SecurityEventRecorder,
} from '../modules/security-events/security-event-recorder.js';

const baseConfig = loadApiConfig({
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '4000',
  LOG_LEVEL: 'silent',
  CORS_ORIGINS: 'http://localhost:5173',
});

const VALID_TOKEN = 'valid-mock-access-token-123456';
const EXPIRED_TOKEN = 'expired-mock-access-token-123456';
const FORGED_TOKEN = 'forged-mock-access-token-123456';

function createMockVerifier(): TokenVerifier {
  return {
    verifyAccessToken: async (token) => {
      if (token === VALID_TOKEN) {
        return {
          ok: true,
          identity: {
            userId: '00000000-0000-4000-8000-0000000000a1',
            identityProvider: 'google',
            displayNameHint: 'Alice Dev',
            avatarUrlHint: 'https://example.com/alice.png',
            email: 'alice@example.test',
          },
        };
      }
      if (token === EXPIRED_TOKEN) {
        return { ok: false, reason: 'expired_token' };
      }
      return { ok: false, reason: 'invalid_token' };
    },
  };
}

function createMockProfileRepo(): ProfileRepository {
  const store = new Map<string, ProfileRecord>();
  return {
    ensureProfile: async (_token, seed) => {
      const existing = store.get(seed.userId);
      if (existing) return existing;
      const created: ProfileRecord = {
        id: seed.userId,
        displayName: seed.displayNameHint ?? 'SyncLab User',
        avatarUrl: seed.avatarUrlHint,
        createdAt: '2026-12-28T00:00:00.000Z',
        updatedAt: '2026-12-28T00:00:00.000Z',
      };
      store.set(seed.userId, created);
      return created;
    },
    updateProfile: async (_token, userId, input) => {
      const current = store.get(userId) ?? {
        id: userId,
        displayName: 'Alice Dev',
        avatarUrl: null,
        createdAt: '2026-12-28T00:00:00.000Z',
        updatedAt: '2026-12-28T00:00:00.000Z',
      };
      const next: ProfileRecord = {
        ...current,
        displayName: input.displayName ?? current.displayName,
        avatarUrl: input.avatarUrl !== undefined ? input.avatarUrl : current.avatarUrl,
        updatedAt: '2026-12-28T01:00:00.000Z',
      };
      store.set(userId, next);
      return next;
    },
  };
}

describe('@synclab/api Phase 04 authentication & authorization (mocked verifier)', () => {
  let app: FastifyInstance | undefined;
  let events: SecurityEventInput[] = [];

  afterEach(async () => {
    events = [];
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  function recorder(): SecurityEventRecorder {
    return {
      record: (event) => {
        events.push(event);
      },
    };
  }

  it('returns 503 AUTH_UNAVAILABLE when auth provider is not configured', async () => {
    app = await buildApp(baseConfig);
    const response = await app.inject({ method: 'GET', url: '/v1/me' });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('AUTH_UNAVAILABLE');
  });

  it('rejects requests without token, with forged token, and with expired token (401)', async () => {
    app = await buildApp(baseConfig, {
      tokenVerifier: createMockVerifier(),
      profileRepository: createMockProfileRepo(),
      eventRecorder: recorder(),
    });

    const missing = await app.inject({ method: 'GET', url: '/v1/me' });
    expect(missing.statusCode).toBe(401);
    expect(missing.json().error.code).toBe('AUTH_REQUIRED');

    const forged = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${FORGED_TOKEN}` },
    });
    expect(forged.statusCode).toBe(401);
    expect(forged.json().error.code).toBe('INVALID_TOKEN');

    const expired = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${EXPIRED_TOKEN}` },
    });
    expect(expired.statusCode).toBe(401);
    expect(expired.json().error.code).toBe('SESSION_EXPIRED');

    // Verify no raw tokens leaked into recorded security events.
    const serializedEvents = JSON.stringify(events);
    expect(serializedEvents).not.toContain(FORGED_TOKEN);
    expect(serializedEvents).not.toContain(EXPIRED_TOKEN);
  });

  it('provisions and returns own profile for valid token on GET /v1/me', async () => {
    app = await buildApp(baseConfig, {
      tokenVerifier: createMockVerifier(),
      profileRepository: createMockProfileRepo(),
      eventRecorder: recorder(),
    });

    const response = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.userId).toBe('00000000-0000-4000-8000-0000000000a1');
    expect(body.identityProvider).toBe('google');
    expect(body.profile.displayName).toBe('Alice Dev');
  });

  it('updates allowed profile fields and rejects mass-assignment / unsafe URLs', async () => {
    app = await buildApp(baseConfig, {
      tokenVerifier: createMockVerifier(),
      profileRepository: createMockProfileRepo(),
      eventRecorder: recorder(),
    });

    const validUpdate = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      payload: { displayName: 'Alice Updated' },
    });
    expect(validUpdate.statusCode).toBe(200);
    expect(validUpdate.json().profile.displayName).toBe('Alice Updated');

    // Mass-assignment attempt (trying to overwrite role or id)
    const massAssign = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      payload: { displayName: 'Hacker', role: 'owner', id: '00000000-0000-0000-0000-0000000000b2' },
    });
    expect(massAssign.statusCode).toBe(400);
    expect(massAssign.json().error.code).toBe('VALIDATION_ERROR');

    // Non-https avatar URL attempt
    const unsafeAvatar = await app.inject({
      method: 'PATCH',
      url: '/v1/me/profile',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      payload: { avatarUrl: 'javascript:alert(1)' },
    });
    expect(unsafeAvatar.statusCode).toBe(400);
    expect(events.some((e) => e.eventType === 'profile.update_rejected')).toBe(true);
  });

  it('enforces rate limiting with 429 safe error envelope', async () => {
    const tightConfig = loadApiConfig({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '4000',
      LOG_LEVEL: 'silent',
      CORS_ORIGINS: 'http://localhost:5173',
      RATE_LIMIT_MAX: '2',
      RATE_LIMIT_WINDOW_MS: '60000',
    });

    app = await buildApp(tightConfig);
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    const limited = await app.inject({ method: 'GET', url: '/health' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
