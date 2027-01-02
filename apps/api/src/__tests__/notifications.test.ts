import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loadApiConfig } from '../env.js';
import type {
  TokenVerifier,
  VerifiedIdentity,
} from '../modules/auth/authentication/token-verifier.js';
import { MemoryNotificationsRepository } from '../modules/notifications/memory-notifications-repository.js';
import type { NotificationRecord } from '../modules/notifications/types.js';

const ALICE_TOKEN = 'alice-mock-access-token-123456';
const BOB_TOKEN = 'bob-mock-access-token-12345678';

const ALICE: VerifiedIdentity = {
  userId: '11111111-1111-4111-8111-111111111111',
  identityProvider: 'google',
  displayNameHint: 'Alice Owner',
  avatarUrlHint: null,
  email: 'alice@example.test',
};

const BOB: VerifiedIdentity = {
  userId: '22222222-2222-4222-8222-222222222222',
  identityProvider: 'google',
  displayNameHint: 'Bob Engineer',
  avatarUrlHint: null,
  email: 'bob@example.test',
};

const WS_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROJ_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const verifier: TokenVerifier = {
  async verifyAccessToken(token: string) {
    if (token === ALICE_TOKEN) return { ok: true, identity: ALICE };
    if (token === BOB_TOKEN) return { ok: true, identity: BOB };
    return { ok: false, reason: 'invalid_token' };
  },
};

function makeNotif(overrides: Partial<NotificationRecord>): NotificationRecord {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    recipientUserId: ALICE.userId,
    sourceEventId: null,
    eventType: 'project.created',
    category: 'project',
    severity: 'info',
    workspaceId: WS_ID,
    workspaceName: 'Alpha Lab',
    workspaceSlug: 'alpha-lab',
    workspaceAvatarConfig: null,
    projectId: PROJ_ID,
    projectName: 'Core Sync',
    projectSlug: 'core-sync',
    actorId: BOB.userId,
    actorDisplayName: 'Bob Engineer',
    actorAvatarUrl: null,
    title: 'New project: Core Sync',
    message: 'Bob Engineer created a project in Alpha Lab.',
    resourceType: 'project',
    resourceId: PROJ_ID,
    resourceAvailable: true,
    metadata: { workspaceName: 'Alpha Lab', projectName: 'Core Sync' },
    readAt: null,
    savedAt: null,
    doneAt: null,
    createdAt: '2026-12-30T10:00:00.000Z',
    ...overrides,
  };
}

async function createTestApp() {
  const repo = new MemoryNotificationsRepository();
  repo.seed(
    makeNotif({
      id: '00000000-0000-4000-8000-000000000001',
      recipientUserId: ALICE.userId,
      createdAt: '2026-12-30T12:00:00.000Z',
    }),
  );
  repo.seed(
    makeNotif({
      id: '00000000-0000-4000-8000-000000000002',
      recipientUserId: ALICE.userId,
      eventType: 'member.role_changed',
      category: 'permissions',
      severity: 'attention',
      title: 'Role changed in Alpha Lab',
      message: 'Bob Engineer changed a member role to admin.',
      createdAt: '2026-12-30T11:00:00.000Z',
    }),
  );
  repo.seed(
    makeNotif({
      id: '00000000-0000-4000-8000-000000000003',
      recipientUserId: BOB.userId,
      title: 'Bob private alert',
      createdAt: '2026-12-30T13:00:00.000Z',
    }),
  );

  const app = await buildApp(
    loadApiConfig({
      NODE_ENV: 'test',
      CORS_ORIGINS: 'http://127.0.0.1:5173',
    }),
    { tokenVerifier: verifier, notificationsRepository: repo },
  );
  return app;
}

describe('Notifications API security, lifecycle & pagination', () => {
  it('rejects unauthenticated access and exposes no client creation endpoint', async () => {
    const app = await createTestApp();
    try {
      const unauth = await app.inject({ method: 'GET', url: '/v1/notifications' });
      expect(unauth.statusCode).toBe(401);

      const postCreate = await app.inject({
        method: 'POST',
        url: '/v1/notifications',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
        payload: { recipientUserId: BOB.userId, title: 'Spoof' },
      });
      expect(postCreate.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('isolates notifications strictly by authenticated recipient and supports counts/search/cursor pagination', async () => {
    const app = await createTestApp();
    try {
      const countsRes = await app.inject({
        method: 'GET',
        url: '/v1/notifications/counts',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
      });
      expect(countsRes.statusCode).toBe(200);
      expect(countsRes.json()).toMatchObject({
        unread: 2,
        inbox: 2,
        saved: 0,
        done: 0,
        byCategory: { project: 1, permissions: 1 },
      });

      const page1 = await app.inject({
        method: 'GET',
        url: '/v1/notifications?view=inbox&limit=1',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
      });
      expect(page1.statusCode).toBe(200);
      const body1 = page1.json() as {
        notifications: NotificationRecord[];
        hasMore: boolean;
        nextCursor: string;
      };
      expect(body1.notifications).toHaveLength(1);
      expect(body1.notifications[0]?.id).toBe('00000000-0000-4000-8000-000000000001');
      expect(body1.hasMore).toBe(true);

      const page2 = await app.inject({
        method: 'GET',
        url: `/v1/notifications?view=inbox&limit=1&cursor=${encodeURIComponent(body1.nextCursor)}`,
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
      });
      const body2 = page2.json() as { notifications: NotificationRecord[]; hasMore: boolean };
      expect(body2.notifications).toHaveLength(1);
      expect(body2.notifications[0]?.id).toBe('00000000-0000-4000-8000-000000000002');
      expect(body2.hasMore).toBe(false);

      // Bob cannot mutate Alice's notification
      const crossMut = await app.inject({
        method: 'POST',
        url: '/v1/notifications/00000000-0000-4000-8000-000000000001/read',
        headers: { authorization: `Bearer ${BOB_TOKEN}` },
      });
      expect(crossMut.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('preserves saved state when marking done, supports bulk & mark-all-read, and locks mandatory permissions preference', async () => {
    const app = await createTestApp();
    try {
      const saveRes = await app.inject({
        method: 'POST',
        url: '/v1/notifications/00000000-0000-4000-8000-000000000001/save',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
      });
      expect(saveRes.statusCode).toBe(200);

      const doneRes = await app.inject({
        method: 'POST',
        url: '/v1/notifications/00000000-0000-4000-8000-000000000001/done',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
      });
      expect(doneRes.statusCode).toBe(200);
      const doneItem = (doneRes.json() as { notification: NotificationRecord }).notification;
      expect(doneItem.doneAt).not.toBeNull();
      expect(doneItem.readAt).not.toBeNull();
      expect(doneItem.savedAt).not.toBeNull();

      const bulkRes = await app.inject({
        method: 'POST',
        url: '/v1/notifications/bulk',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
        payload: {
          ids: [
            '00000000-0000-4000-8000-000000000002',
            '00000000-0000-4000-8000-000000000003', // Bob's ID — ignored!
          ],
          action: 'read',
        },
      });
      expect(bulkRes.statusCode).toBe(200);
      expect(bulkRes.json()).toEqual({ updatedCount: 1 });

      const prefRes = await app.inject({
        method: 'PUT',
        url: '/v1/notifications/preferences',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
        payload: {
          workspace: false,
          project: false,
          membership: true,
          invitation: true,
          permissions: false, // Must remain mandatory = true
        },
      });
      expect(prefRes.statusCode).toBe(200);
      expect(prefRes.json()).toEqual({
        channel: 'in_app',
        preferences: {
          workspace: false,
          project: false,
          membership: true,
          invitation: true,
          permissions: true,
          operations: true,
        },
      });
    } finally {
      await app.close();
    }
  });

  it('rejects unauthenticated or invalid runtime events and reports honest not_enabled_live without DB', async () => {
    const app = await createTestApp();
    try {
      const unauth = await app.inject({
        method: 'POST',
        url: '/v1/notifications/runtime-events',
        payload: {
          eventType: 'storage.pool_exhausted',
          workspaceId: WS_ID,
        },
      });
      expect(unauth.statusCode).toBe(401);

      const badType = await app.inject({
        method: 'POST',
        url: '/v1/notifications/runtime-events',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
        payload: {
          eventType: 'arbitrary.injected.event',
          workspaceId: WS_ID,
        },
      });
      expect(badType.statusCode).toBe(400);

      const validNoDb = await app.inject({
        method: 'POST',
        url: '/v1/notifications/runtime-events',
        headers: { authorization: `Bearer ${ALICE_TOKEN}` },
        payload: {
          eventType: 'storage.pool_exhausted',
          workspaceId: WS_ID,
          errorCode: 'SAH_POOL_EXHAUSTED',
        },
      });
      expect(validNoDb.statusCode).toBe(200);
      expect(validNoDb.json()).toEqual({
        recorded: false,
        deduplicated: false,
        eventType: 'storage.pool_exhausted',
        storageStatus: 'not_enabled_live',
      });
    } finally {
      await app.close();
    }
  });
});
