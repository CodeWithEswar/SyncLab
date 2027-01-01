import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  evaluateEffectiveMemberPermissions,
  roleHasPermission,
  type Permission,
  type ResourceType,
  type WorkspaceAvatarConfig,
  type WorkspaceRole,
} from '@synclab/permissions';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import {
  generateInvitationToken,
  hashInvitationToken,
  normalizeEmail,
} from './invitation-crypto.js';
import {
  acceptInvitationSchema,
  auditEventsQuerySchema,
  checkWorkspaceSlugSchema,
  createInvitationSchema,
  createProjectSchema,
  createWorkspaceSchema,
  transferOwnershipSchema,
  updateMemberRoleSchema,
  updateProjectSchema,
  updateWorkspaceSchema,
} from './schemas.js';
import type { GovernanceRepository, MemberRecord, WorkspaceRecord } from './types.js';

export interface WorkspaceRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly repository: GovernanceRepository | null;
}

function requireAuth(request: FastifyRequest) {
  const auth = getAuthContext(request);
  const token = getVerifiedBearerToken(request);
  if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
  return { auth, token };
}

function requireRepo(deps: WorkspaceRouteDependencies): GovernanceRepository {
  if (!deps.repository) {
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Workspace storage is not configured.');
  }
  return deps.repository;
}

async function resolveWorkspaceAndMember(
  repo: GovernanceRepository,
  token: string,
  idOrSlug: string,
  userId: string,
): Promise<{ workspace: WorkspaceRecord; membership: MemberRecord }> {
  const workspace = await repo.getWorkspaceByIdOrSlug(token, idOrSlug);
  if (!workspace) {
    throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
  }
  const membership = await repo.getMembership(token, workspace.id, userId);
  if (!membership || membership.status !== 'active') {
    // Conceal existence of private workspaces from non-members (AUTHZ-020).
    throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
  }
  return { workspace, membership };
}

export function registerWorkspaceRoutes(
  app: FastifyInstance,
  deps: WorkspaceRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  function assertWorkspaceAction(
    requestId: string,
    actorId: string,
    workspace: WorkspaceRecord,
    membership: MemberRecord,
    action: Permission,
    resourceType: ResourceType,
    extra?: {
      resourceId?: string;
      targetUserId?: string;
      targetRole?: WorkspaceRole;
      currentTargetRole?: WorkspaceRole;
      projectStatus?: 'active' | 'archived';
    },
  ): void {
    deps.authorization.assertAllowed(requestId, {
      actorId,
      accessMode: 'authenticated',
      action,
      resourceType,
      workspaceId: workspace.id,
      workspaceType: workspace.type,
      workspaceStatus: workspace.status,
      workspaceRole: membership.role,
      membershipStatus: membership.status,
      ...(extra ?? {}),
    });
  }

  // --- Workspaces ---
  app.get('/v1/workspaces', guard, async (request) => {
    const { auth, token } = requireAuth(request);
    const repo = requireRepo(deps);
    const workspaces = await repo.listWorkspacesForUser(token, auth.userId);
    return { workspaces };
  });

  app.get('/v1/workspaces/slug-availability', guard, async (request) => {
    const { token } = requireAuth(request);
    const repo = requireRepo(deps);
    const parsed = checkWorkspaceSlugSchema.safeParse(request.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid slug availability query.');
    }
    const result = await repo.checkWorkspaceSlugAvailability(
      token,
      parsed.data.slug,
      parsed.data.excludeId,
    );
    return result;
  });

  app.post('/v1/workspaces', guard, async (request, reply) => {
    const { auth, token } = requireAuth(request);
    const repo = requireRepo(deps);
    const parsed = createWorkspaceSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workspace payload.');
    }
    const workspace = await repo.createWorkspace(token, {
      actorId: auth.userId,
      name: parsed.data.name,
      slug: parsed.data.slug,
      description: parsed.data.description ?? null,
      type: parsed.data.type,
      avatarConfig: parsed.data.avatarConfig ?? null,
      requestId: request.id,
    });
    return reply.status(201).send({ workspace });
  });

  app.get<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'workspace:read',
        'workspace',
        {
          resourceId: workspace.id,
        },
      );
      const [members, projects] = await Promise.all([
        repo.listMembers(token, workspace.id),
        repo.listProjects(token, workspace.id),
      ]);
      return {
        workspace: {
          ...workspace,
          role: membership.role,
          memberCount: members.length,
          projectCount: projects.length,
        },
      };
    },
  );

  app.patch<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const parsed = updateWorkspaceSchema.safeParse(request.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workspace update.');
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'workspace:update',
        'workspace',
        {
          resourceId: workspace.id,
        },
      );
      const patch: {
        name?: string;
        description?: string | null;
        avatarConfig?: WorkspaceAvatarConfig | null;
      } = {};
      if (parsed.data.name !== undefined) patch.name = parsed.data.name;
      if (parsed.data.description !== undefined) patch.description = parsed.data.description;
      if (parsed.data.avatarConfig !== undefined) patch.avatarConfig = parsed.data.avatarConfig;
      const updated = await repo.updateWorkspace(
        token,
        workspace.id,
        patch,
        auth.userId,
        request.id,
      );
      return { workspace: { ...updated, role: membership.role } };
    },
  );

  app.post<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/archive',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'workspace:archive',
        'workspace',
        {
          resourceId: workspace.id,
        },
      );
      const updated = await repo.setWorkspaceStatus(
        token,
        workspace.id,
        'archived',
        auth.userId,
        request.id,
      );
      return { workspace: updated };
    },
  );

  app.post<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/restore',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'workspace:restore',
        'workspace',
        {
          resourceId: workspace.id,
        },
      );
      const updated = await repo.setWorkspaceStatus(
        token,
        workspace.id,
        'active',
        auth.userId,
        request.id,
      );
      return { workspace: updated };
    },
  );

  app.delete<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId',
    guard,
    async (request, reply) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'workspace:delete',
        'workspace',
        {
          resourceId: workspace.id,
        },
      );
      await repo.deleteWorkspace(token, workspace.id, auth.userId, request.id);
      return reply.status(204).send();
    },
  );

  // --- Members & Ownership Transfer ---
  app.get<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/members',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'member:read',
        'member',
      );
      const members = await repo.listMembers(token, workspace.id);
      return { members };
    },
  );

  app.get<{ Params: { workspaceId: string; memberId: string } }>(
    '/v1/workspaces/:workspaceId/members/:memberId/permissions',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'member:read',
        'member',
      );
      const target = await repo.getMembership(token, workspace.id, request.params.memberId);
      if (!target || target.status !== 'active') {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
      }
      const permissions = evaluateEffectiveMemberPermissions({
        memberId: target.userId,
        role: target.role,
        membershipStatus: target.status,
        workspaceId: workspace.id,
        workspaceType: workspace.type,
        workspaceStatus: workspace.status,
      });
      return {
        member: {
          userId: target.userId,
          displayName: target.displayName,
          avatarUrl: target.avatarUrl,
          role: target.role,
          status: target.status,
        },
        workspaceType: workspace.type,
        workspaceStatus: workspace.status,
        permissions,
      };
    },
  );

  app.patch<{ Params: { workspaceId: string; memberId: string } }>(
    '/v1/workspaces/:workspaceId/members/:memberId',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const parsed = updateMemberRoleSchema.safeParse(request.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid role update.');
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      const target = await repo.getMembership(token, workspace.id, request.params.memberId);
      if (!target || target.status !== 'active') {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
      }
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'member:update',
        'member',
        {
          resourceId: target.userId,
          targetUserId: target.userId,
          currentTargetRole: target.role,
          targetRole: parsed.data.role,
        },
      );
      const updated = await repo.updateMemberRole(
        token,
        workspace.id,
        target.userId,
        parsed.data.role,
        auth.userId,
        request.id,
      );
      return { member: updated };
    },
  );

  app.delete<{ Params: { workspaceId: string; memberId: string } }>(
    '/v1/workspaces/:workspaceId/members/:memberId',
    guard,
    async (request, reply) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      const target = await repo.getMembership(token, workspace.id, request.params.memberId);
      if (!target || target.status !== 'active') {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
      }
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'member:remove',
        'member',
        {
          resourceId: target.userId,
          targetUserId: target.userId,
          currentTargetRole: target.role,
        },
      );
      await repo.removeMember(
        token,
        workspace.id,
        target.userId,
        auth.userId,
        'member.removed',
        request.id,
      );
      return reply.status(204).send();
    },
  );

  app.post<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/leave',
    guard,
    async (request, reply) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'member:leave',
        'member',
        {
          resourceId: auth.userId,
        },
      );
      await repo.removeMember(
        token,
        workspace.id,
        auth.userId,
        auth.userId,
        'member.left',
        request.id,
      );
      return reply.status(204).send();
    },
  );

  app.post<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/ownership-transfer',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const parsed = transferOwnershipSchema.safeParse(request.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid target user.');
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'workspace:transfer_ownership',
        'workspace',
        { resourceId: workspace.id, targetUserId: parsed.data.targetUserId },
      );
      await repo.transferOwnership(
        token,
        workspace.id,
        auth.userId,
        parsed.data.targetUserId,
        request.id,
      );
      return { ok: true, previousOwnerNewRole: 'admin' };
    },
  );

  // --- Invitations ---
  app.get<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/invitations',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'invitation:read',
        'invitation',
      );
      const invitations = await repo.listInvitations(token, workspace.id);
      return { invitations };
    },
  );

  app.post<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/invitations',
    guard,
    async (request, reply) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const parsed = createInvitationSchema.safeParse(request.body);
      if (!parsed.success)
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid invitation payload.');
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'member:invite',
        'invitation',
        {
          targetRole: parsed.data.role,
        },
      );

      const { rawToken, tokenHash } = generateInvitationToken();
      const expiresAt = new Date(Date.now() + parsed.data.expiresInHours * 3_600_000).toISOString();
      const invitation = await repo.createInvitation(token, {
        workspaceId: workspace.id,
        emailNormalized: normalizeEmail(parsed.data.email),
        role: parsed.data.role,
        tokenHash,
        invitedBy: auth.userId,
        expiresAt,
        requestId: request.id,
      });

      // Raw token returned once for explicit copy-link workflow (no email provider configured).
      return reply.status(201).send({
        invitation,
        inviteToken: rawToken,
        emailDeliveryConfigured: false,
      });
    },
  );

  app.post<{ Params: { workspaceId: string; id: string } }>(
    '/v1/workspaces/:workspaceId/invitations/:id/revoke',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'invitation:revoke',
        'invitation',
        {
          resourceId: request.params.id,
        },
      );
      const invitation = await repo.revokeInvitation(
        token,
        workspace.id,
        request.params.id,
        auth.userId,
        request.id,
      );
      return { invitation };
    },
  );

  app.post<{ Params: { workspaceId: string; id: string } }>(
    '/v1/workspaces/:workspaceId/invitations/:id/reissue',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      const existing = await repo.getInvitationById(token, workspace.id, request.params.id);
      if (!existing) throw new AppError(404, 'INVITATION_INVALID', 'Invitation not found.');
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'invitation:resend',
        'invitation',
        {
          resourceId: request.params.id,
          targetRole: existing.role,
        },
      );
      const { rawToken, tokenHash } = generateInvitationToken();
      const expiresAt = new Date(Date.now() + 72 * 3_600_000).toISOString();
      const invitation = await repo.reissueInvitation(
        token,
        workspace.id,
        request.params.id,
        tokenHash,
        expiresAt,
        auth.userId,
        request.id,
      );
      return { invitation, inviteToken: rawToken, emailDeliveryConfigured: false };
    },
  );

  // Public read-only safe invitation summary (never consumes token or exposes private workspace data).
  app.get('/v1/invitations/summary', async (request, reply) => {
    const repo = requireRepo(deps);
    void reply.header('Cache-Control', 'no-store');
    void reply.header('Referrer-Policy', 'no-referrer');
    const parsed = acceptInvitationSchema.safeParse(request.query);
    if (!parsed.success) {
      throw new AppError(400, 'INVITATION_INVALID', 'Invalid invitation token.');
    }
    if (!repo.getInvitationSummary) {
      throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Invitation lookup is unavailable.');
    }
    const tokenHash = hashInvitationToken(parsed.data.token);
    const summary = await repo.getInvitationSummary(tokenHash);
    if (!summary) {
      throw new AppError(404, 'INVITATION_INVALID', 'Invitation not found.');
    }
    return { invitation: summary };
  });

  app.post('/v1/invitations/accept', guard, async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    const { auth, token } = requireAuth(request);
    const repo = requireRepo(deps);
    if (!auth.email) {
      throw new AppError(
        403,
        'INVITATION_IDENTITY_MISMATCH',
        'A verified account email is required to accept invitations.',
      );
    }
    const parsed = acceptInvitationSchema.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'INVITATION_INVALID', 'Invalid invitation token.');
    const tokenHash = hashInvitationToken(parsed.data.token);
    return repo.acceptInvitation(token, {
      tokenHash,
      verifiedEmail: auth.email,
      actorId: auth.userId,
      requestId: request.id,
    });
  });

  app.post('/v1/invitations/decline', guard, async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    const { auth, token } = requireAuth(request);
    const repo = requireRepo(deps);
    if (!auth.email) {
      throw new AppError(
        403,
        'INVITATION_IDENTITY_MISMATCH',
        'A verified account email is required to decline invitations.',
      );
    }
    const parsed = acceptInvitationSchema.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'INVITATION_INVALID', 'Invalid invitation token.');
    if (!repo.declineInvitation) {
      throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Invitation decline is unavailable.');
    }
    const tokenHash = hashInvitationToken(parsed.data.token);
    return repo.declineInvitation(token, {
      tokenHash,
      verifiedEmail: auth.email,
      actorId: auth.userId,
      requestId: request.id,
    });
  });

  // --- Projects ---
  app.get<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/projects',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:read',
        'project',
      );
      const projects = await repo.listProjects(token, workspace.id);
      return { projects };
    },
  );

  app.post<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/projects',
    guard,
    async (request, reply) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const parsed = createProjectSchema.safeParse(request.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid project payload.');
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:create',
        'project',
      );
      const project = await repo.createProject(token, {
        workspaceId: workspace.id,
        name: parsed.data.name,
        slug: parsed.data.slug,
        description: parsed.data.description ?? null,
        createdBy: auth.userId,
        requestId: request.id,
      });
      return reply.status(201).send({ project });
    },
  );

  app.get<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/projects/slug-availability',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const parsed = checkWorkspaceSlugSchema.safeParse(request.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid slug availability query.');
      }
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:read',
        'project',
      );
      return repo.checkProjectSlugAvailability(
        token,
        workspace.id,
        parsed.data.slug,
        parsed.data.excludeId,
      );
    },
  );

  app.get<{ Params: { workspaceId: string; projectId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:read',
        'project',
      );
      const project = await repo.getProjectByIdOrSlug(
        token,
        workspace.id,
        request.params.projectId,
      );
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      return { project };
    },
  );

  app.get<{ Params: { workspaceId: string; projectId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/summary',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:read',
        'project',
      );
      const project = await repo.getProjectByIdOrSlug(
        token,
        workspace.id,
        request.params.projectId,
      );
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      if (!repo.getProjectSummary) {
        throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Project summary is unavailable.');
      }
      const includeAudit = roleHasPermission(membership.role, 'audit:read');
      const summary = await repo.getProjectSummary(token, workspace.id, project.id, {
        includeAudit,
      });
      return { summary };
    },
  );

  app.patch<{ Params: { workspaceId: string; projectId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const parsed = updateProjectSchema.safeParse(request.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid project update.');
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      const project = await repo.getProjectByIdOrSlug(
        token,
        workspace.id,
        request.params.projectId,
      );
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:update',
        'project',
        {
          resourceId: project.id,
          projectStatus: project.status,
        },
      );
      const patch: { name?: string; description?: string | null } = {};
      if (parsed.data.name !== undefined) patch.name = parsed.data.name;
      if (parsed.data.description !== undefined) patch.description = parsed.data.description;
      const updated = await repo.updateProject(
        token,
        workspace.id,
        project.id,
        patch,
        auth.userId,
        request.id,
      );
      return { project: updated };
    },
  );

  app.post<{ Params: { workspaceId: string; projectId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/archive',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      const project = await repo.getProjectByIdOrSlug(
        token,
        workspace.id,
        request.params.projectId,
      );
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:archive',
        'project',
        {
          resourceId: project.id,
          projectStatus: project.status,
        },
      );
      const updated = await repo.setProjectStatus(
        token,
        workspace.id,
        project.id,
        'archived',
        auth.userId,
        request.id,
      );
      return { project: updated };
    },
  );

  app.post<{ Params: { workspaceId: string; projectId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/restore',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      const project = await repo.getProjectByIdOrSlug(
        token,
        workspace.id,
        request.params.projectId,
      );
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:restore',
        'project',
        {
          resourceId: project.id,
          projectStatus: project.status,
        },
      );
      const updated = await repo.setProjectStatus(
        token,
        workspace.id,
        project.id,
        'active',
        auth.userId,
        request.id,
      );
      return { project: updated };
    },
  );

  app.delete<{ Params: { workspaceId: string; projectId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId',
    guard,
    async (request, reply) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      const project = await repo.getProjectByIdOrSlug(
        token,
        workspace.id,
        request.params.projectId,
      );
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      assertWorkspaceAction(
        request.id,
        auth.userId,
        workspace,
        membership,
        'project:delete',
        'project',
        {
          resourceId: project.id,
          projectStatus: project.status,
        },
      );
      await repo.deleteProject(token, workspace.id, project.id, auth.userId, request.id);
      return reply.status(204).send();
    },
  );

  // --- Audit Events ---
  app.get<{ Params: { workspaceId: string } }>(
    '/v1/workspaces/:workspaceId/audit-events',
    guard,
    async (request) => {
      const { auth, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const parsed = auditEventsQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid audit query parameters.');
      }
      const { workspace, membership } = await resolveWorkspaceAndMember(
        repo,
        token,
        request.params.workspaceId,
        auth.userId,
      );
      assertWorkspaceAction(request.id, auth.userId, workspace, membership, 'audit:read', 'audit');
      const opts = {
        limit: parsed.data.limit,
        ...(parsed.data.cursor !== undefined ? { cursor: parsed.data.cursor } : {}),
        ...(parsed.data.outcome !== undefined ? { outcome: parsed.data.outcome } : {}),
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(parsed.data.resourceType !== undefined
          ? { resourceType: parsed.data.resourceType }
          : {}),
        ...(parsed.data.projectId !== undefined ? { projectId: parsed.data.projectId } : {}),
      };
      if (repo.listAuditEventsPage) {
        return repo.listAuditEventsPage(token, workspace.id, opts);
      }
      const events = await repo.listAuditEvents(token, workspace.id, opts);
      return { events, nextCursor: null, hasMore: false };
    },
  );
}
