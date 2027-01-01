import { isDeepStrictEqual } from 'node:util';
import type { ApiConfig } from '../../env.js';
import { createUserSupabaseClient } from '../../infrastructure/supabase/client.js';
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
    registrationKey: z.string().uuid().optional(),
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
  readonly config: ApiConfig;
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
  async function registry(token: string, workspaceId: string, projectId: string) {
    if (
      !deps.config.SUPABASE_URL ||
      !deps.config.SUPABASE_PUBLISHABLE_KEY ||
      !deps.governanceRepository
    )
      throw new AppError(503, 'DEVICE_REGISTRY_UNAVAILABLE', 'Device registry is unavailable.');
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspaceId,
      projectId,
    );
    if (!project || project.status !== 'active')
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Active project not found.');
    const client = createUserSupabaseClient(deps.config, token);
    const list = () =>
      client
        .from('devices')
        .select(fields)
        .eq('workspace_id', workspaceId)
        .eq('project_id', projectId)
        .eq('device_type', 'virtual')
        .neq('status', 'decommissioned')
        .is('retired_at', null);
    return { client, list };
  }
  const fields =
    'id,workspace_id,project_id,name,device_profile,replica_id,incarnation_id,created_at,created_by,metadata';
  function failure(code: string): never {
    if (code === 'PVD10')
      throw new AppError(409, 'DEVICE_LIMIT', 'The project has reached its device quota.');
    if (code === '42501') throw new AppError(403, 'FORBIDDEN', 'Device operation denied.');
    throw new AppError(
      503,
      'DEVICE_REGISTRY_UNAVAILABLE',
      'Device registry unavailable. Check database migrations and retry.',
    );
  }
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'audit:read'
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
    const { list } = await registry(token, workspaceId, params.data.projectId);
    const { data, error } = await list().order('created_at');
    if (error) failure(error.code);
    return { devices: data, storageStatus: 'postgres' };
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
    const { workspaceId, displayName, profile, registrationKey, ...metadata } = body.data;
    const { client, list } = await registry(token, workspaceId, params.data.projectId);
    const { data, error } = await client
      .from('devices')
      .insert({
        workspace_id: workspaceId,
        project_id: params.data.projectId,
        created_by: auth.userId,
        name: displayName,
        device_profile: profile,
        metadata,
        registration_key: registrationKey,
      })
      .select(fields)
      .single();
    if (error) {
      if (registrationKey && (error.code === '23505' || error.code === 'PVD10')) {
        const previous = await list()
          .eq('registration_key', registrationKey)
          .eq('created_by', auth.userId)
          .maybeSingle();
        if (
          previous.data &&
          previous.data.name === displayName &&
          previous.data.device_profile === profile &&
          isDeepStrictEqual(previous.data.metadata, metadata)
        )
          return { device: previous.data };
        if (previous.data)
          throw new AppError(
            409,
            'REGISTRATION_KEY_REUSED',
            'This registration was already submitted with different settings. Refresh the registry.',
          );
      }
      failure(error.code);
    }
    return { device: data };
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
    const { list } = await registry(token, workspaceId, params.data.projectId);
    const { data, error } = await list().eq('id', params.data.deviceId).maybeSingle();
    if (error) failure(error.code);
    if (data) return { device: data };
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
    const { workspaceId, displayName, profile, description } = body.data;
    if (description !== undefined || (!displayName && !profile))
      throw new AppError(400, 'INVALID_REQUEST', 'Supply a name or profile.');
    const { client } = await registry(token, workspaceId, params.data.projectId);
    const { data, error } = await client
      .from('devices')
      .update({ name: displayName, device_profile: profile })
      .eq('workspace_id', workspaceId)
      .eq('project_id', params.data.projectId)
      .eq('id', params.data.deviceId)
      .eq('device_type', 'virtual')
      .neq('status', 'decommissioned')
      .is('retired_at', null)
      .select(fields)
      .maybeSingle();
    if (error) failure(error.code);
    if (!data) throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found.');
    return { device: data };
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
      'Retirement requires verification of outstanding replica work.',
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
    await requireAccess(token, workspaceId, auth.userId, 'audit:read');
    const { client, list } = await registry(token, workspaceId, params.data.projectId);
    const device = await list().eq('id', params.data.deviceId).maybeSingle();
    if (device.error) failure(device.error.code);
    if (!device.data) throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found.');
    const { data, error } = await client
      .from('workspace_audit_events')
      .select('id,action,actor_id,created_at')
      .eq('workspace_id', workspaceId)
      .eq('resource_type', 'device')
      .eq('resource_id', params.data.deviceId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) failure(error.code);
    return { events: data };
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
