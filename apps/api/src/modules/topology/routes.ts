import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();

const saveTopologyBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    name: z.string().trim().min(1).max(80),
    formatVersion: z.literal(1),
    layoutMode: z.enum(['manual', 'layered-horizontal', 'layered-vertical', 'radial']),
    nodes: z
      .array(
        z
          .object({
            nodeId: z.string().min(1).max(160),
            position: z
              .object({
                x: z.number().finite().min(-100_000).max(100_000),
                y: z.number().finite().min(-100_000).max(100_000),
              })
              .strict(),
            pinned: z.boolean(),
            hidden: z.boolean(),
          })
          .strict(),
      )
      .max(200),
  })
  .strict();

export interface TopologyRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify endpoints for versioned topology layout persistence (`TOP-012`–`014`).
 * Stores presentation coordinates only — never mutates device identity or sync state.
 */
export function registerTopologyRoutes(
  app: FastifyInstance,
  deps: TopologyRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action: 'topology:read' | 'topology:save-layout',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'TOPOLOGY_STORAGE_UNAVAILABLE',
        'Authoritative topology layout storage is not configured.',
      );
    }
    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, workspaceId);
    if (!workspace) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const membership = await deps.governanceRepository.getMembership(token, workspace.id, actorId);
    if (!membership || membership.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const decision = deps.authorization.evaluate({
      actorId,
      accessMode: 'authenticated',
      action,
      resourceType: 'simulation',
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for topology operation.');
    }
  }

  app.get('/v1/projects/:projectId/topologies', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'topology:read');
    return {
      projectId: params.data.projectId,
      layouts: [],
      storageStatus: 'not_enabled_live',
    };
  });

  app.post('/v1/projects/:projectId/topologies', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = saveTopologyBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid topology layout payload.',
      );
    }

    await requireAccess(token, body.data.workspaceId, auth.userId, 'topology:save-layout');
    throw new AppError(
      503,
      'TOPOLOGY_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 22 topology storage is not enabled live in this runtime.',
    );
  });
}
