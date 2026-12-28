import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  DOMAIN_CHAOS_ACTIONS,
  DOMAIN_CHAOS_ASSERTIONS,
  DOMAIN_TEMPLATES_V1,
  analyzeSchemaCompatibility,
  parseCsvSafe,
  type CollectionSchemaV1,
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

export interface DatasetRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify endpoints for Dataset & Transaction Studio (`DATA-001`, `DATA-022`, `DATA-032`).
 * Never exposes arbitrary SQL, never accepts untrusted executable scripts, and returns honest 503
 * when authoritative PostgreSQL Phase 25 persistence is not enabled live.
 */
export function registerDatasetRoutes(app: FastifyInstance, deps: DatasetRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'datasets:read'
      | 'datasets:import'
      | 'datasets:inspect-invariants'
      | 'schemas:read'
      | 'transactions:inspect'
      | 'transactions:execute',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'DATASET_STORAGE_UNAVAILABLE',
        'Authoritative dataset storage is not configured.',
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
      resourceType: 'dataset',
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for dataset operation.');
    }
  }

  app.get('/v1/projects/:projectId/datasets/templates', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'datasets:read');
    return {
      projectId: params.data.projectId,
      templates: DOMAIN_TEMPLATES_V1,
    };
  });

  app.get('/v1/projects/:projectId/invariants', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'datasets:inspect-invariants');
    return {
      projectId: params.data.projectId,
      supportedActions: DOMAIN_CHAOS_ACTIONS,
      supportedAssertions: DOMAIN_CHAOS_ASSERTIONS,
      storageStatus: 'not_enabled_live',
    };
  });

  app.post('/v1/projects/:projectId/schemas/compatibility', guard, async (request) => {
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
    await requireAccess(token, workspaceId, auth.userId, 'schemas:read');

    const fromSchema = body?.['fromSchema'] as CollectionSchemaV1 | undefined;
    const toSchema = body?.['toSchema'] as CollectionSchemaV1 | undefined;
    if (
      !fromSchema ||
      !toSchema ||
      !Array.isArray(fromSchema.fields) ||
      !Array.isArray(toSchema.fields)
    ) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        'fromSchema and toSchema with fields are required.',
      );
    }
    return analyzeSchemaCompatibility(fromSchema, toSchema);
  });

  app.post('/v1/projects/:projectId/imports/validate', guard, async (request) => {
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
    await requireAccess(token, workspaceId, auth.userId, 'datasets:import');

    const csvText = body?.['csv'];
    if (typeof csvText !== 'string') {
      throw new AppError(400, 'INVALID_REQUEST', 'csv string field is required.');
    }
    const parsed = parseCsvSafe(csvText);
    return {
      ok: parsed.ok,
      headers: parsed.headers,
      rowCount: parsed.rows.length,
      issues: parsed.issues,
    };
  });

  app.get('/v1/projects/:projectId/transactions', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'transactions:inspect');
    return {
      projectId: params.data.projectId,
      transactions: [],
      storageStatus: 'not_enabled_live',
    };
  });

  app.post('/v1/projects/:projectId/transactions', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.body as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'transactions:execute');
    throw new AppError(
      503,
      'DATASET_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 25 transaction persistence is not enabled live in this runtime.',
    );
  });
}
