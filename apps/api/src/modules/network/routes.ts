import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NETWORK_PRESETS_V1 } from '@synclab/core';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();

const directionalSchema = z
  .object({
    baseLatencyMs: z.number().finite().min(0).max(30_000),
    jitterMs: z.number().finite().min(0).max(10_000),
    lossProbability: z.number().finite().min(0).max(1),
    duplicateProbability: z.number().finite().min(0).max(1),
    maxAdditionalCopies: z.number().int().min(0).max(5),
    reorderProbability: z.number().finite().min(0).max(1),
    reorderWindowMs: z.number().finite().min(0).max(10_000),
    bandwidthKbps: z.number().finite().min(8).max(1_000_000).nullable(),
  })
  .strict();

const createPolicyBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    deviceId: z.string().uuid(),
    name: z.string().trim().min(1).max(80),
    enabled: z.boolean(),
    blackout: z.boolean(),
    seed: z.string().min(1).max(128),
    outbound: directionalSchema,
    inbound: directionalSchema,
    timeoutMs: z.number().finite().min(1).max(60_000).nullable(),
    clockOffsetMs: z.number().finite().min(-86_400_000).max(86_400_000),
  })
  .strict();

export interface NetworkRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify routes for Phase 23 network condition policies & presets (`NET-001`, `NET-008`, `NET-030`).
 * Never exposes OS-level networking or remote browser worker injection.
 */
export function registerNetworkRoutes(app: FastifyInstance, deps: NetworkRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action: 'network:read-policy' | 'network:create-policy' | 'network:inspect-events',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'NETWORK_STORAGE_UNAVAILABLE',
        'Authoritative network policy storage is not configured.',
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
      throw new AppError(
        403,
        'FORBIDDEN',
        'Insufficient permission for network condition operation.',
      );
    }
  }

  app.get('/v1/projects/:projectId/network/presets', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'network:read-policy');
    return { projectId: params.data.projectId, presets: NETWORK_PRESETS_V1 };
  });

  app.get('/v1/projects/:projectId/network/policies', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'network:read-policy');
    return { projectId: params.data.projectId, policies: [], storageStatus: 'not_enabled_live' };
  });

  app.post('/v1/projects/:projectId/network/policies', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = createPolicyBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid network policy payload.',
      );
    }

    await requireAccess(token, body.data.workspaceId, auth.userId, 'network:create-policy');
    throw new AppError(
      503,
      'NETWORK_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 23 network policy storage is not enabled live in this runtime.',
    );
  });

  app.get('/v1/projects/:projectId/network/events', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'network:inspect-events');
    return { projectId: params.data.projectId, events: [] };
  });
}
