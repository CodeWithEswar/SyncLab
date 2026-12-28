import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  buildConflictComparison,
  planBulkConflictResolution,
  type BulkConflictCandidate,
  type EvidenceSnapshot,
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

export interface ConflictRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify endpoints for Phase 26 Conflict Inspection & Bulk Resolution Planning
 * (`INS-010`, `INS-022`, `INS-027`). Never mutates records during comparison or preview.
 */
export function registerConflictRoutes(
  app: FastifyInstance,
  deps: ConflictRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'conflicts:read'
      | 'conflicts:inspect-evidence'
      | 'conflicts:bulk-preview'
      | 'conflicts:bulk-resolve',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'CONFLICT_STORAGE_UNAVAILABLE',
        'Authoritative conflict storage is not configured.',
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
      resourceType: 'sync',
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for conflict operation.');
    }
  }

  app.get('/v1/projects/:projectId/conflicts', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'conflicts:read');
    return {
      projectId: params.data.projectId,
      conflicts: [],
      storageStatus: 'not_enabled_live',
    };
  });

  app.post('/v1/projects/:projectId/conflicts/compare', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'conflicts:inspect-evidence');

    const conflictId = typeof body?.['conflictId'] === 'string' ? body['conflictId'] : 'unknown';
    const base = body?.['base'] as EvidenceSnapshot | undefined;
    const local = body?.['local'] as EvidenceSnapshot | undefined;
    const remote = body?.['remote'] as EvidenceSnapshot | undefined;
    if (!base || !local || !remote) {
      throw new AppError(400, 'INVALID_REQUEST', 'base, local, and remote snapshots required.');
    }
    return buildConflictComparison({
      conflictId,
      evidenceVersion: 'ev-v1',
      base,
      local,
      remote,
      currentAuthoritativeRevision:
        typeof body?.['currentAuthoritativeRevision'] === 'string'
          ? body['currentAuthoritativeRevision']
          : null,
      causalRelationship: 'concurrent',
    });
  });

  app.post('/v1/projects/:projectId/conflicts/bulk/preview', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'conflicts:bulk-preview');

    const candidates = body?.['candidates'];
    if (!Array.isArray(candidates) || candidates.length > 200) {
      throw new AppError(400, 'INVALID_REQUEST', 'candidates array (<= 200 items) required.');
    }
    return planBulkConflictResolution(candidates as readonly BulkConflictCandidate[]);
  });

  app.post('/v1/projects/:projectId/conflicts/bulk/execute', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'conflicts:bulk-resolve');
    throw new AppError(
      503,
      'CONFLICT_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 26 bulk conflict execution is not enabled live in this runtime.',
    );
  });
}
