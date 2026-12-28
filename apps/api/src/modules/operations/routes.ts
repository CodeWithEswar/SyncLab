import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  planDeadLetterRecovery,
  redactDiagnosticHeaders,
  redactDiagnosticPayload,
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

export interface OperationRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify endpoints for Phase 27 Operation Inspection & Dead-Letter Recovery Planning
 * (`OPS-013`, `OPS-017`, `OPS-018`, `OPS-019`). Never enables unrestricted HTTP replay.
 */
export function registerOperationRoutes(
  app: FastifyInstance,
  deps: OperationRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'operations:read'
      | 'operations:inspect-requests'
      | 'operations:preview-recovery'
      | 'operations:execute-recovery',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'OPERATION_STORAGE_UNAVAILABLE',
        'Authoritative operation storage is not configured.',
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
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for operation action.');
    }
  }

  app.get('/v1/projects/:projectId/operations', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'operations:read');
    return {
      projectId: params.data.projectId,
      operations: [],
      storageStatus: 'not_enabled_live',
    };
  });

  app.post('/v1/projects/:projectId/operations/diagnostics/redact', guard, async (request) => {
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
    await requireAccess(token, workspaceId, auth.userId, 'operations:inspect-requests');

    const rawHeaders =
      body?.['headers'] && typeof body['headers'] === 'object' && !Array.isArray(body['headers'])
        ? (body['headers'] as Record<string, string | undefined>)
        : {};
    return {
      headers: redactDiagnosticHeaders(rawHeaders),
      payload: redactDiagnosticPayload(body?.['payload'] ?? null),
    };
  });

  app.post(
    '/v1/projects/:projectId/operations/:operationId/recovery-plan',
    guard,
    async (request) => {
      const auth = getAuthContext(request);
      const token = getVerifiedBearerToken(request);
      if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

      const body = request.body as Record<string, unknown> | null;
      const workspaceId = body?.['workspaceId'];
      if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
        throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
      }
      await requireAccess(token, workspaceId, auth.userId, 'operations:preview-recovery');

      const operationId = (request.params as { operationId: string }).operationId;
      const failureKind = body?.['failureKind'];
      if (
        failureKind !== 'unknown_outcome' &&
        failureKind !== 'transient_exhausted' &&
        failureKind !== 'conflict' &&
        failureKind !== 'invalid_payload' &&
        failureKind !== 'domain_constraint'
      ) {
        throw new AppError(400, 'INVALID_REQUEST', 'Valid failureKind required.');
      }
      return planDeadLetterRecovery({
        operationId,
        failureKind,
        authorized: true,
        hasReceiptLookup: Boolean(body?.['hasReceiptLookup']),
      });
    },
  );

  app.post('/v1/projects/:projectId/operations/:operationId/recover', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'operations:execute-recovery');
    throw new AppError(
      503,
      'OPERATION_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 27 dead-letter execution is not enabled live in this runtime.',
    );
  });
}
