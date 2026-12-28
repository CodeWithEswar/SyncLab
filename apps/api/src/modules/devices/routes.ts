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
const deviceParamsSchema = z
  .object({ projectId: z.string().uuid(), deviceId: z.string().uuid() })
  .strict();

const createDeviceBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    displayName: z.string().trim().min(1).max(80),
    description: z.string().max(300).optional(),
    profile: z.enum(['desktop', 'laptop', 'mobile', 'tablet', 'server', 'custom']),
    initialTransportMode: z.enum(['enabled', 'isolated']).default('enabled'),
    maxQueuedOperations: z.number().int().min(10).max(10_000).default(500),
    autoSyncEnabled: z.boolean().default(true),
  })
  .strict();

const updateDeviceBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    displayName: z.string().trim().min(1).max(80).optional(),
    description: z.string().max(300).optional(),
    profile: z.enum(['desktop', 'laptop', 'mobile', 'tablet', 'server', 'custom']).optional(),
  })
  .strict();

export interface DeviceRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify routes for Phase 21 virtual device registration (`DEV-012`–`014`, `DEV-035`).
 * Server endpoints manage durable registration metadata only — they never claim to control
 * browser-local SQLite workers remotely.
 */
export function registerDeviceRoutes(app: FastifyInstance, deps: DeviceRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'device:read'
      | 'device:create'
      | 'device:update'
      | 'device:retire'
      | 'device:run-diagnostics',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'DEVICE_REGISTRY_UNAVAILABLE',
        'Authoritative device registry storage is not configured.',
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
      resourceType: 'device',
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for device operation.');
    }
  }

  app.get('/v1/projects/:projectId/devices', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'device:read');
    return {
      projectId: params.data.projectId,
      devices: [],
      storageStatus: 'not_enabled_live',
    };
  });

  app.post('/v1/projects/:projectId/devices', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = createDeviceBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid device registration request.',
      );
    }

    await requireAccess(token, body.data.workspaceId, auth.userId, 'device:create');
    throw new AppError(
      503,
      'DEVICE_REGISTRY_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 21 device registry is not enabled live in this runtime.',
    );
  });

  app.get('/v1/projects/:projectId/devices/:deviceId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = deviceParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid device parameters.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'device:read');
    throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found.');
  });

  app.patch('/v1/projects/:projectId/devices/:deviceId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = deviceParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid device parameters.');

    const body = updateDeviceBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Invalid device update payload.');
    }

    await requireAccess(token, body.data.workspaceId, auth.userId, 'device:update');
    throw new AppError(
      503,
      'DEVICE_REGISTRY_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 21 device registry is not enabled live in this runtime.',
    );
  });

  app.post('/v1/projects/:projectId/devices/:deviceId/retire', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = deviceParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid device parameters.');

    const workspaceId = (request.body as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'device:retire');
    throw new AppError(
      503,
      'DEVICE_REGISTRY_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 21 device registry is not enabled live in this runtime.',
    );
  });

  app.get('/v1/projects/:projectId/devices/:deviceId/activity', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = deviceParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid device parameters.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'device:read');
    return { deviceId: params.data.deviceId, events: [] };
  });

  app.get('/v1/projects/:projectId/devices/:deviceId/diagnostics', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = deviceParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid device parameters.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'device:run-diagnostics');
    throw new AppError(
      503,
      'DEVICE_RUNTIME_LOCAL_ONLY',
      'Browser-local worker diagnostics are only available inside the local runtime.',
    );
  });
}
