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

  it('checks workspace slug availability without leaking tenant metadata', async () => {
    const server = await setup();

    // Unauthenticated rejected
    expect(
      (
        await server.inject({
          method: 'GET',
          url: '/v1/workspaces/slug-availability?slug=alpha-lab',
        })
      ).statusCode,
    ).toBe(401);

    // Invalid slug rejected
    expect(
      (
        await server.inject({
          method: 'GET',
          url: '/v1/workspaces/slug-availability?slug=INVALID_SLUG',
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(400);

    // Available before creation
    const freeRes = await server.inject({
      method: 'GET',
      url: '/v1/workspaces/slug-availability?slug=alpha-lab',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
    });
    expect(freeRes.statusCode).toBe(200);
    expect(freeRes.json()).toEqual({ slug: 'alpha-lab', available: true, scope: 'global' });

    const created = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Alpha Lab', slug: 'alpha-lab', type: 'team' },
    });
    expect(created.statusCode).toBe(201);
    const wsId = created.json().workspace.id as string;

    // Carol sees taken=false only, zero workspace ID/name leakage
    const takenRes = await server.inject({
      method: 'GET',
      url: '/v1/workspaces/slug-availability?slug=alpha-lab',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
    });
    expect(takenRes.statusCode).toBe(200);
    expect(takenRes.json()).toEqual({ slug: 'alpha-lab', available: false, scope: 'global' });

    // Excluding own workspace ID reports available
    const selfRes = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/slug-availability?slug=alpha-lab&excludeId=${wsId}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(selfRes.statusCode).toBe(200);
    expect(selfRes.json()).toEqual({ slug: 'alpha-lab', available: true, scope: 'global' });
  });

  it('checks project slug availability scoped per workspace and hides private workspaces', async () => {
    const server = await setup();

    const wsRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Project Scope', slug: 'project-scope', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    const projRes = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/projects`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Sync Engine', slug: 'sync-engine' },
    });
    const projId = projRes.json().project.id as string;

    // Non-member Carol gets 404 (conceals workspace)
    expect(
      (
        await server.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}/projects/slug-availability?slug=sync-engine`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    // Owner sees taken
    const taken = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/projects/slug-availability?slug=sync-engine`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(taken.statusCode).toBe(200);
    expect(taken.json()).toEqual({ slug: 'sync-engine', available: false });

    // Excluding own project reports available
    const self = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/projects/slug-availability?slug=sync-engine&excludeId=${projId}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(self.statusCode).toBe(200);
    expect(self.json()).toEqual({ slug: 'sync-engine', available: true });

    // Different slug reports available
    const free = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/projects/slug-availability?slug=new-engine`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(free.statusCode).toBe(200);
    expect(free.json()).toEqual({ slug: 'new-engine', available: true });
  });

  it('paginates, filters, and isolates workspace audit events with safe metadata', async () => {
    const server = await setup();

    const wsRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Audit Lab', slug: 'audit-lab', type: 'team' },
    });
    const wsId = wsRes.json().workspace.id as string;

    // Create 3 projects -> total 4 events (workspace.created + 3 project.created)
    for (const slug of ['proj-a', 'proj-b', 'proj-c']) {
      await server.inject({
        method: 'POST',
        url: `/v1/workspaces/${wsId}/projects`,
        headers: { authorization: `Bearer ${USERS.alice.token}` },
        payload: { name: `Project ${slug}`, slug },
      });
    }

    // Outsider Carol cannot read audit events
    expect(
      (
        await server.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}/audit-events?limit=2`,
          headers: { authorization: `Bearer ${USERS.carol.token}` },
        })
      ).statusCode,
    ).toBe(404);

    // Malformed cursor rejected
    expect(
      (
        await server.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}/audit-events?cursor=not-a-valid-cursor`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(400);

    // Page 1 (limit=2)
    const p1 = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/audit-events?limit=2`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(p1.statusCode).toBe(200);
    const body1 = p1.json() as {
      events: { id: string; action: string }[];
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(body1.events).toHaveLength(2);
    expect(body1.hasMore).toBe(true);
    expect(body1.nextCursor).toBeTruthy();

    // Page 2 (cursor)
    const p2 = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/audit-events?limit=2&cursor=${encodeURIComponent(body1.nextCursor ?? '')}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(p2.statusCode).toBe(200);
    const body2 = p2.json() as { events: { id: string; action: string }[]; hasMore: boolean };
    expect(body2.events).toHaveLength(2);
    expect(body2.hasMore).toBe(false);

    // Zero overlap across pages
    const ids = [...body1.events, ...body2.events].map((e) => e.id);
    expect(new Set(ids).size).toBe(4);

    // Category filter returns only project events
    const projOnly = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/audit-events?category=project`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    const projEvents = projOnly.json().events as { action: string; resourceId: string | null }[];
    expect(projEvents).toHaveLength(3);
    expect(projEvents.every((e) => e.action.startsWith('project.'))).toBe(true);

    // Malformed projectId rejected with 400
    expect(
      (
        await server.inject({
          method: 'GET',
          url: `/v1/workspaces/${wsId}/audit-events?projectId=not-a-uuid`,
          headers: { authorization: `Bearer ${USERS.alice.token}` },
        })
      ).statusCode,
    ).toBe(400);

    // Valid projectId returns only events scoped to that project
    const scopedId = projEvents[0]?.resourceId;
    if (scopedId) {
      const scopedRes = await server.inject({
        method: 'GET',
        url: `/v1/workspaces/${wsId}/audit-events?projectId=${scopedId}`,
        headers: { authorization: `Bearer ${USERS.alice.token}` },
      });
      expect(scopedRes.statusCode).toBe(200);
      const scopedEvents = scopedRes.json().events as { resourceId: string | null }[];
      expect(scopedEvents.length).toBeGreaterThanOrEqual(1);
      expect(scopedEvents.every((e) => e.resourceId === scopedId)).toBe(true);
    }
  });

  it('persists, validates, audits, and isolates workspace avatarConfig', async () => {
    const server = await setup();

    const createRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        name: 'Avatar Lab',
        slug: 'avatar-lab',
        type: 'team',
        avatarConfig: { palette: 'cobalt', geometry: 'orbit', variation: 3 },
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json().workspace as {
      id: string;
      avatarConfig: { palette: string | null; geometry: string | null; variation: number } | null;
    };
    expect(created.avatarConfig).toEqual({ palette: 'cobalt', geometry: 'orbit', variation: 3 });

    // Rejects invalid palette, invalid geometry, unknown fields, and out-of-range variation
    for (const badConfig of [
      { palette: 'not-a-color', geometry: 'orbit', variation: 0 },
      { palette: 'cobalt', geometry: 'hexagon', variation: 0 },
      { palette: 'cobalt', geometry: 'orbit', variation: -1 },
      { palette: 'cobalt', geometry: 'orbit', variation: 10000 },
      { palette: 'cobalt', geometry: 'orbit', variation: 0, extra: true },
    ]) {
      const badRes = await server.inject({
        method: 'PATCH',
        url: `/v1/workspaces/${created.id}`,
        headers: { authorization: `Bearer ${USERS.alice.token}` },
        payload: { avatarConfig: badConfig },
      });
      expect(badRes.statusCode).toBe(400);
    }

    // Outsider Carol gets 404 (no existence leak)
    const carolRes = await server.inject({
      method: 'PATCH',
      url: `/v1/workspaces/${created.id}`,
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: { avatarConfig: { palette: 'teal', geometry: 'waves', variation: 1 } },
    });
    expect(carolRes.statusCode).toBe(404);

    // Owner updates avatarConfig alone -> emits workspace.avatar_updated audit event
    const patchRes = await server.inject({
      method: 'PATCH',
      url: `/v1/workspaces/${created.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { avatarConfig: { palette: 'teal', geometry: 'waves', variation: 7 } },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().workspace.avatarConfig).toEqual({
      palette: 'teal',
      geometry: 'waves',
      variation: 7,
    });

    const auditRes = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${created.id}/audit-events?category=workspace`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(auditRes.statusCode).toBe(200);
    const events = auditRes.json().events as {
      action: string;
      metadata: Record<string, unknown>;
    }[];
    const avatarEvent = events.find((e) => e.action === 'workspace.avatar_updated');
    expect(avatarEvent).toBeDefined();
    expect(avatarEvent?.metadata).toMatchObject({
      name: 'Avatar Lab',
      slug: 'avatar-lab',
      palette: 'teal',
      geometry: 'waves',
      variation: 7,
    });

    // Clearing avatarConfig to null resets back to default
    const resetRes = await server.inject({
      method: 'PATCH',
      url: `/v1/workspaces/${created.id}`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { avatarConfig: null },
    });
    expect(resetRes.statusCode).toBe(200);
    expect(resetRes.json().workspace.avatarConfig).toBeNull();
  });

  it('serves server-evaluated member effective permissions and blocks admin reissuing admin invites', async () => {
    const server = await setup();

    const createRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'RBAC Lab', slug: 'rbac-lab', type: 'team' },
    });
    const wsId = createRes.json().workspace.id as string;

    // Owner invites Bob as Admin and Bob accepts
    const invBob = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { email: USERS.bob.email, role: 'admin' },
    });
    expect(invBob.statusCode).toBe(201);
    const acceptBob = await server.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { token: invBob.json().inviteToken as string },
    });
    expect(acceptBob.statusCode).toBe(200);

    // Owner creates a pending Admin invitation for a third email
    const invAdmin = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { email: 'pending-admin@example.test', role: 'admin' },
    });
    expect(invAdmin.statusCode).toBe(201);
    const adminInviteId = invAdmin.json().invitation.id as string;

    // Admin Bob CANNOT reissue Owner's admin invitation (P1 regression guard)
    const bobReissue = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations/${adminInviteId}/reissue`,
      headers: { authorization: `Bearer ${USERS.bob.token}` },
    });
    expect(bobReissue.statusCode).toBe(403);

    // Outsider Carol gets 404 on effective permissions endpoint
    const carolPerms = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/members/${USERS.bob.id}/permissions`,
      headers: { authorization: `Bearer ${USERS.carol.token}` },
    });
    expect(carolPerms.statusCode).toBe(404);

    // Owner inspects Admin Bob's effective permissions from server
    const bobPermsRes = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/members/${USERS.bob.id}/permissions`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(bobPermsRes.statusCode).toBe(200);
    const body = bobPermsRes.json() as {
      member: { role: string };
      permissions: { id: string; state: string }[];
    };
    expect(body.member.role).toBe('admin');
    const byId = new Map(body.permissions.map((p) => [p.id, p.state]));
    expect(byId.get('workspace:archive')).toBe('denied');
    expect(byId.get('workspace:update')).toBe('allowed');
    expect(byId.get('member:invite:admin')).toBe('denied');
    expect(byId.get('member:update:editor_viewer')).toBe('conditional');
    expect(byId.get('audit:read')).toBe('allowed');
  });

  it('serves safe public invitation summary, enforces recipient-bound decline, and returns workspaceSlug on accept', async () => {
    const server = await setup();

    const createRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: {
        name: 'Invite Flow Lab',
        slug: 'invite-flow-lab',
        type: 'team',
        avatarConfig: { palette: 'teal', geometry: 'orbit', variation: 1 },
      },
    });
    const wsId = createRes.json().workspace.id as string;

    // Invite Bob as Editor
    const invBob = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { email: USERS.bob.email, role: 'editor' },
    });
    const bobToken = invBob.json().inviteToken as string;

    // Public summary endpoint requires NO auth, sets no-store & no-referrer, masks email, never leaks hash
    const sumRes = await server.inject({
      method: 'GET',
      url: `/v1/invitations/summary?token=${encodeURIComponent(bobToken)}`,
    });
    expect(sumRes.statusCode).toBe(200);
    expect(sumRes.headers['cache-control']).toBe('no-store');
    expect(sumRes.headers['referrer-policy']).toBe('no-referrer');
    const summary = sumRes.json().invitation as {
      status: string;
      role: string;
      emailMasked: string;
      workspace: { name: string; slug: string; avatarConfig: { palette: string } | null };
      inviter: { displayName: string };
    };
    expect(summary.status).toBe('pending');
    expect(summary.role).toBe('editor');
    expect(summary.emailMasked).toBe('b***b@example.test');
    expect(summary.workspace.name).toBe('Invite Flow Lab');
    expect(summary.workspace.slug).toBe('invite-flow-lab');
    expect(summary.workspace.avatarConfig?.palette).toBe('teal');
    expect(summary.inviter.displayName).toBe('Alice Owner');
    expect(JSON.stringify(summary)).not.toContain('tokenHash');
    expect(JSON.stringify(summary)).not.toContain(USERS.bob.email);

    // Wrong account Carol CANNOT decline Bob's invitation
    const carolDecline = await server.inject({
      method: 'POST',
      url: '/v1/invitations/decline',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: { token: bobToken },
    });
    expect(carolDecline.statusCode).toBe(403);

    // Bob declines -> cannot subsequently accept
    const bobDecline = await server.inject({
      method: 'POST',
      url: '/v1/invitations/decline',
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { token: bobToken },
    });
    expect(bobDecline.statusCode).toBe(200);
    expect(bobDecline.json()).toEqual({ ok: true, workspaceName: 'Invite Flow Lab' });

    const bobAcceptAfterDecline = await server.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { token: bobToken },
    });
    expect(bobAcceptAfterDecline.statusCode).toBe(409);

    // New invite for Carol accepted -> returns workspaceSlug
    const invCarol = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsId}/invitations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { email: USERS.carol.email, role: 'viewer' },
    });
    const acceptCarol = await server.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: { token: invCarol.json().inviteToken as string },
    });
    expect(acceptCarol.statusCode).toBe(200);
    expect(acceptCarol.json()).toEqual({
      workspaceId: wsId,
      workspaceSlug: 'invite-flow-lab',
    });

    // Audit events contain invitation.declined & invitation.accepted without raw tokens
    const auditRes = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsId}/audit-events?category=invitation`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    const actions = (auditRes.json().events as { action: string }[]).map((e) => e.action);
    expect(actions).toContain('invitation.declined');
    expect(actions).toContain('invitation.accepted');
    expect(JSON.stringify(auditRes.json())).not.toContain(bobToken);
  });

  it('serves authorized project summary with cross-workspace isolation and audit:read gating', async () => {
    const server = await setup();

    const wsARes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Summary Alpha', slug: 'summary-alpha', type: 'team' },
    });
    const wsAId = wsARes.json().workspace.id as string;

    const wsBRes = await server.inject({
      method: 'POST',
      url: '/v1/workspaces',
      headers: { authorization: `Bearer ${USERS.carol.token}` },
      payload: { name: 'Summary Beta', slug: 'summary-beta', type: 'team' },
    });
    const wsBId = wsBRes.json().workspace.id as string;

    const projARes = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsAId}/projects`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { name: 'Replica Core', slug: 'replica-core' },
    });
    const projAId = projARes.json().project.id as string;

    // Invite Bob as editor to Workspace A
    const invRes = await server.inject({
      method: 'POST',
      url: `/v1/workspaces/${wsAId}/invitations`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
      payload: { email: USERS.bob.email, role: 'editor' },
    });
    await server.inject({
      method: 'POST',
      url: '/v1/invitations/accept',
      headers: { authorization: `Bearer ${USERS.bob.token}` },
      payload: { token: invRes.json().inviteToken as string },
    });

    // Owner Alice receives summary with project-filtered audit events
    const ownerRes = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsAId}/projects/${projAId}/summary`,
      headers: { authorization: `Bearer ${USERS.alice.token}` },
    });
    expect(ownerRes.statusCode).toBe(200);
    const ownerSummary = ownerRes.json().summary as {
      projectId: string;
      workspaceId: string;
      auditPermission: boolean;
      recentActivityStatus: string;
      recentActivity: { action: string; resourceId: string | null }[];
      resources: { collections: number | null; devices: number | null };
      sync: { totalOperations: number | null; openConflicts: number | null };
    };
    expect(ownerSummary.projectId).toBe(projAId);
    expect(ownerSummary.workspaceId).toBe(wsAId);
    expect(ownerSummary.auditPermission).toBe(true);
    expect(ownerSummary.recentActivityStatus).toBe('ok');
    expect(ownerSummary.recentActivity.length).toBeGreaterThanOrEqual(1);
    expect(ownerSummary.recentActivity.every((e) => e.resourceId === projAId)).toBe(true);

    // Editor Bob receives counts, but audit events are restricted server-side
    const editorRes = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsAId}/projects/${projAId}/summary`,
      headers: { authorization: `Bearer ${USERS.bob.token}` },
    });
    expect(editorRes.statusCode).toBe(200);
    const editorSummary = editorRes.json().summary as typeof ownerSummary;
    expect(editorSummary.auditPermission).toBe(false);
    expect(editorSummary.recentActivityStatus).toBe('restricted');
    expect(editorSummary.recentActivity).toEqual([]);

    // Cross-workspace lookup conceals project existence with 404
    const crossRes = await server.inject({
      method: 'GET',
      url: `/v1/workspaces/${wsBId}/projects/${projAId}/summary`,
      headers: { authorization: `Bearer ${USERS.carol.token}` },
    });
    expect(crossRes.statusCode).toBe(404);
  });
});
