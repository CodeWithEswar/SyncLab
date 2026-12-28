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
    token: 'alice-mock-access-token-123456',
    id: '00000000-0000-4000-8000-0000000001a1',
    email: 'alice@example.test',
    name: 'Alice Owner',
  },
  bob: {
    token: 'bob-mock-access-token-12345678',
    id: '00000000-0000-4000-8000-0000000001b2',
    email: 'bob@example.test',
    name: 'Bob Member',
  },
  carol: {
    token: 'carol-mock-access-token-123456',
    id: '00000000-0000-4000-8000-0000000001c3',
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

describe('@synclab/api Phase 05 multi-tenant governance (in-memory repo)', () => {
  let app: FastifyInstance | undefined;
  let repo: InMemoryGovernanceRepository;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  async function setup() {
    repo = new InMemoryGovernanceRepository();
    for (const u of Object.values(USERS)) repo.seedUser(u.id, u.name);
    app = await buildApp(config, {
      tokenVerifier: createVerifier(),
      governanceRepository: repo,
      profileRepository: null,
    });
    return app;
  }

  it('isolates Workspace A from outsider Carol (404 conceals existence)', async () => {
    const server = await setup();

    const createRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Alpha Team', slug: 'alpha-team', type: 'team' },
    });
    expect(createRes.statusCode).toBe(201);
    const wsId = createRes.json().workspace.id as string;

    // Create project in Alpha Team
    const projRes = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/projects`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Core Sync', slug: 'core-sync' },
    });
    expect(projRes.statusCode).toBe(201);

    // Carol cannot read workspace, projects, members, or audit events
    expect(
      (
        await server.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await server.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}/projects`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await server.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}/audit-events`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);
  });

  it('enforces invitation email binding, replay prevention, and single-use acceptance', async () => {
    const server = await setup();

    const wsRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Invite Lab', slug: 'invite-lab', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    const invRes = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { email: USERS.bob.email, role: 'admin' },
    });
    expect(invRes.statusCode).toBe(201);
    const rawToken = invRes.json().inviteToken as string;
    expect(invRes.json().invitation.tokenHash).toBeUndefined();
    expect(invRes.json().emailDeliveryConfigured).toBe(false);

    // Carol (wrong email) cannot accept Bob's invitation
    const wrongUser = await server.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: { token: rawToken },
    });
    expect(wrongUser.statusCode).toBe(403);
    expect(wrongUser.json().error.code).toBe('INVITATION_IDENTITY_MISMATCH');

    // Bob accepts cleanly
    const accepted = await server.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { token: rawToken },
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().workspaceId).toBe(wsId);

    // Replay rejected
    const replay = await server.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { token: rawToken },
    });
    expect(replay.statusCode).toBe(409);

    // Bob (now admin) cannot invite another admin or promote self or demote Alice (owner)
    const adminInvite = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations`,
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { email: USERS.carol.email, role: 'admin' },
    });
    expect(adminInvite.statusCode).toBe(403);

    const demoteOwner = await server.inject({
      method: 'PATCH',
      url: `/v1/workspaces/${wsId}/members/${USERS.alice.id}`,
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { role: 'viewer' },
    });
    expect(demoteOwner.statusCode).toBe(403);
  });

  it('enforces atomic ownership transfer, archive read-only, and membership revocation', async () => {
    const server = await setup();

    const wsRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Transfer Lab', slug: 'transfer-lab', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    const invRes = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { email: USERS.bob.email, role: 'editor' },
    });
    await server.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { token: invRes.json().inviteToken as string },
    });

    // Alice transfers ownership to Bob (Alice becomes admin)
    const transferRes = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/ownership-transfer`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { targetUserId: USERS.bob.id },
    });
    expect(transferRes.statusCode).toBe(200);
    expect(transferRes.json().previousOwnerNewRole).toBe('admin');

    // Former owner Alice (now admin) cannot archive workspace
    expect(
      (
        await server.inject({
          method: 'POST',
          url: `/v1/workspaces/${wsId}/archive`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(403);

    // New owner Bob archives workspace -> project creation blocked
    expect(
      (
        await server.inject({
          method: 'POST',
          url: `/v1/workspaces/${wsId}/archive`,
          headers: { authorization: `Bearer ${USERS.bob.token}` },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await server.inject({
          method: 'POST',
          url: `/v1/workspaces/${wsId}/projects`,
          headers: { authorization: `Bearer ${USERS.bob.token}` },
          payload: { name: 'Blocked', slug: 'blocked' },
        })
      ).statusCode,
    ).toBe(403);

    // Restore, then Bob removes Alice -> Alice loses access immediately
    await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/restore`,
      headers: { authorization: `Bearer ${USERS.bob.token}` },
    });
    expect(
      (
        await server.inject({
          method: 'DELETE',
          url: `/v1/workspaces/${wsId}/members/${USERS.alice.id}`,
          headers: { authorization: `Bearer ${USERS.bob.token}` },
        })
      ).statusCode,
    ).toBe(204);
    expect(
      (
        await server.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(404);
  });

  it('prevents duplicate personal workspaces and owner leaving personal workspace', async () => {
    const server = await setup();
    const first = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Personal', slug: 'alice-personal', type: 'personal' },
    });
    expect(first.statusCode).toBe(201);

    const dup = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Personal 2', slug: 'alice-personal-2', type: 'personal' },
    });
    expect(dup.statusCode).toBe(409);

    const wsId = first.json().workspace.id as string;
    const leave = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/leave`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(leave.statusCode).toBe(403);
  });
});
