import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  SIM_0028_EVENTS,
  SIM_0028_MANIFEST,
  forkExperiment,
  validateReplayCompatibility,
} from '@synclab/core';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();

export interface ReplayRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify endpoints for Phase 28 Time Machine & Replay (`TIME-001`, `TIME-018`, `TIME-023`, `TIME-026`).
 * Strictly sandboxed — never dispatches production side effects or mutates live records.
 */
export function registerReplayRoutes(app: FastifyInstance, deps: ReplayRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action: 'experiments:read' | 'experiments:verify' | 'experiments:fork',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'REPLAY_STORAGE_UNAVAILABLE',
        'Authoritative replay storage is not configured.',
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
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for replay operation.');
    }
  }

  app.get('/v1/projects/:projectId/replay/experiments', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'experiments:read');
    return {
      projectId: params.data.projectId,
      experiments: [SIM_0028_MANIFEST],
      storageStatus: 'not_enabled_live',
    };
  });

  app.post('/v1/projects/:projectId/replay/verify', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'experiments:verify');

    const formatVersion = Number(body?.['formatVersion']);
    const engineVersion = typeof body?.['engineVersion'] === 'string' ? body['engineVersion'] : '';
    return validateReplayCompatibility({ formatVersion, engineVersion });
  });

  app.post('/v1/projects/:projectId/replay/fork', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'experiments:fork');

    const forkBoundarySequence = Number(body?.['forkBoundarySequence']);
    if (
      !Number.isInteger(forkBoundarySequence) ||
      forkBoundarySequence < 1 ||
      forkBoundarySequence > SIM_0028_EVENTS.length
    ) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid forkBoundarySequence (1..10) required.');
    }
    const forked = forkExperiment({
      parent: SIM_0028_MANIFEST,
      forkExperimentId: `SIM-0028-FORK-${forkBoundarySequence}`,
      forkName: `Fork of SIM-0028 @ event ${forkBoundarySequence}`,
      forkBoundarySequence,
      events: SIM_0028_EVENTS,
      createdAt: new Date().toISOString(),
    });
    return {
      manifest: forked.manifest,
      sharedEventCount: forked.sharedEvents.length,
      persistedLive: false,
    };
  });
}
