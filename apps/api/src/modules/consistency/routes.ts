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

const projectIdParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const runIdParamsSchema = z
  .object({ projectId: z.string().uuid(), runId: z.string().uuid() })
  .strict();

const verifyBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    comparisonMode: z.enum([
      'authoritative-replica-state',
      'local-working-state',
      'crdt-internal-state',
      'projected-application-state',
      'replication-metadata',
    ]),
    comparisonBoundary: z.string().min(1).max(128).nullable().optional(),
  })
  .strict();

const reconcileBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    verificationId: z.string().uuid(),
    planId: z.string().uuid(),
  })
  .strict();

export interface ConsistencyRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify routes for Phase 20 consistency & convergence inspection (`CONS-027`, `CONS-036`).
 * Returns 404 to conceal non-member workspaces and 503 honestly when PG consistency storage is not configured.
 */
export function registerConsistencyRoutes(
  app: FastifyInstance,
  deps: ConsistencyRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireProjectAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'consistency:read'
      | 'consistency:verify'
      | 'consistency:reconcile'
      | 'consistency:inspect-manifest'
      | 'consistency:inspect-findings',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'CONSISTENCY_UNAVAILABLE',
        'Consistency verification storage is not configured in this runtime.',
      );
    }
    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, workspaceId);
    if (!workspace) {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const membership = await deps.governanceRepository.getMembership(token, workspace.id, actorId);
    if (!membership || membership.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const decision = deps.authorization.evaluate({
      actorId,
      accessMode: 'authenticated',
      action,
      resourceType: 'sync',
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for consistency operation.');
    }
  }

  app.post('/v1/projects/:projectId/consistency/verify', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = verifyBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid consistency verification request.',
      );
    }

    await requireProjectAccess(token, body.data.workspaceId, auth.userId, 'consistency:verify');

    throw new AppError(
      503,
      'CONSISTENCY_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL consistency storage (Phase 20 migration) is not enabled in this runtime.',
    );
  });

  app.get('/v1/projects/:projectId/consistency/runs', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireProjectAccess(token, workspaceId, auth.userId, 'consistency:read');

    return {
      projectId: params.data.projectId,
      runs: [],
      storageStatus: 'not_enabled_live',
    };
  });

  app.get('/v1/projects/:projectId/consistency/runs/:runId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = runIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId or runId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireProjectAccess(token, workspaceId, auth.userId, 'consistency:read');

    throw new AppError(404, 'VERIFICATION_RUN_NOT_FOUND', 'Verification run not found.');
  });

  app.get('/v1/projects/:projectId/consistency/runs/:runId/findings', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = runIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId or runId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireProjectAccess(token, workspaceId, auth.userId, 'consistency:inspect-findings');

    return {
      runId: params.data.runId,
      findings: [],
    };
  });

  app.get('/v1/projects/:projectId/consistency/manifests', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireProjectAccess(token, workspaceId, auth.userId, 'consistency:inspect-manifest');

    return {
      projectId: params.data.projectId,
      manifests: [],
    };
  });

  app.post('/v1/projects/:projectId/consistency/reconcile', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = reconcileBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid reconciliation request.',
      );
    }

    await requireProjectAccess(token, body.data.workspaceId, auth.userId, 'consistency:reconcile');

    throw new AppError(
      503,
      'CONSISTENCY_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL reconciliation storage is not enabled in this runtime.',
    );
  });
}
