import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  sanitizeNotificationMetadata,
  sanitizeNotificationPreferences,
  type NotificationBulkAction,
} from '@synclab/permissions';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { GovernanceRepository } from '../workspaces/types.js';
import {
  notificationBulkSchema,
  notificationIdParamsSchema,
  notificationListQuerySchema,
  notificationMarkAllReadSchema,
  notificationPreferencesSchema,
  runtimeEventInputSchema,
} from './schemas.js';
import type { NotificationsRepository } from './types.js';

export interface NotificationRuntimeDb {
  query(text: string, params?: readonly unknown[]): Promise<{ readonly rowCount?: number | null }>;
}

export interface NotificationRoutesDeps {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly repository: NotificationsRepository | null;
  readonly governanceRepository?: GovernanceRepository | null;
  readonly runtimeEventsDb?: NotificationRuntimeDb | null;
}

const RUNTIME_EVENT_DEDUP_WINDOW_MS = 5 * 60 * 1000;
const runtimeEventDedupCache = new Map<string, number>();

function checkRuntimeDedup(key: string, nowMs: number): boolean {
  // Bound cache size to avoid unbounded memory growth.
  if (runtimeEventDedupCache.size > 2000) {
    for (const [k, ts] of runtimeEventDedupCache.entries()) {
      if (nowMs - ts >= RUNTIME_EVENT_DEDUP_WINDOW_MS) {
        runtimeEventDedupCache.delete(k);
      }
    }
  }
  const prev = runtimeEventDedupCache.get(key);
  if (prev !== undefined && nowMs - prev < RUNTIME_EVENT_DEDUP_WINDOW_MS) {
    return true;
  }
  runtimeEventDedupCache.set(key, nowMs);
  return false;
}

function requireRepo(deps: NotificationRoutesDeps): NotificationsRepository {
  if (!deps.repository) {
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Notification service is unavailable.');
  }
  return deps.repository;
}

function requireAuth(request: FastifyRequest): { userId: string; token: string } {
  const auth = getAuthContext(request);
  const token = getVerifiedBearerToken(request);
  if (!auth || !token) {
    throw new AppError(401, 'AUTH_REQUIRED', 'Authentication is required.');
  }
  return { userId: auth.userId, token };
}

export function registerNotificationRoutes(
  app: FastifyInstance,
  deps: NotificationRoutesDeps,
): void {
  const guard = { preHandler: [deps.authenticate] };

  app.get('/v1/notifications', guard, async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    const { userId, token } = requireAuth(request);
    const repo = requireRepo(deps);
    const parsed = notificationListQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid notification query parameters.');
    }
    return repo.list(token, userId, parsed.data);
  });

  app.get('/v1/notifications/counts', guard, async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    const { userId, token } = requireAuth(request);
    const repo = requireRepo(deps);
    return repo.getCounts(token, userId);
  });

  app.get('/v1/notifications/preferences', guard, async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    const { userId, token } = requireAuth(request);
    const repo = requireRepo(deps);
    const preferences = await repo.getPreferences(token, userId);
    return { preferences, channel: 'in_app' as const };
  });

  app.put('/v1/notifications/preferences', guard, async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    const { userId, token } = requireAuth(request);
    const repo = requireRepo(deps);
    const parsed = notificationPreferencesSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid notification preferences payload.');
    }
    const safe = sanitizeNotificationPreferences(parsed.data);
    const preferences = await repo.updatePreferences(token, userId, safe);
    return { preferences, channel: 'in_app' as const };
  });

  app.post('/v1/notifications/mark-all-read', guard, async (request) => {
    const { userId, token } = requireAuth(request);
    const repo = requireRepo(deps);
    const parsed = notificationMarkAllReadSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid mark-all-read payload.');
    }
    const updatedCount = await repo.markAllRead(token, userId, parsed.data);
    return { updatedCount };
  });

  app.post('/v1/notifications/bulk', guard, async (request) => {
    const { userId, token } = requireAuth(request);
    const repo = requireRepo(deps);
    const parsed = notificationBulkSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid bulk notification action payload.');
    }
    const updatedCount = await repo.applyBulkAction(
      token,
      userId,
      parsed.data.ids,
      parsed.data.action,
    );
    return { updatedCount };
  });

  const actionRoutes: readonly { path: string; action: NotificationBulkAction }[] = [
    { path: '/v1/notifications/:id/read', action: 'read' },
    { path: '/v1/notifications/:id/unread', action: 'unread' },
    { path: '/v1/notifications/:id/save', action: 'save' },
    { path: '/v1/notifications/:id/unsave', action: 'unsave' },
    { path: '/v1/notifications/:id/done', action: 'done' },
    { path: '/v1/notifications/:id/restore', action: 'restore' },
  ];

  for (const route of actionRoutes) {
    app.post<{ Params: { id: string } }>(route.path, guard, async (request) => {
      const { userId, token } = requireAuth(request);
      const repo = requireRepo(deps);
      const params = notificationIdParamsSchema.safeParse(request.params);
      if (!params.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid notification ID.');
      }
      const updated = await repo.applyAction(token, userId, params.data.id, route.action);
      if (!updated) {
        throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
      }
      return { notification: updated };
    });
  }

  /**
   * Safe, authenticated, allowlisted intake for browser-originated operational
   * runtime events (e.g. SQLite SAH pool exhaustion, initialization failure,
   * recovery, live protocol mismatch). Never accepts raw payloads, tokens, or
   * client-chosen recipient lists; routes through canonical `workspace_audit_events`
   * -> `private.dispatch_audit_notification()` -> `public.notifications`.
   */
  app.post('/v1/notifications/runtime-events', guard, async (request, reply) => {
    void reply.header('Cache-Control', 'no-store');
    const { userId, token } = requireAuth(request);
    const parsed = runtimeEventInputSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid runtime event payload.');
    }

    const body = parsed.data;
    if (!deps.governanceRepository || !deps.runtimeEventsDb) {
      return {
        recorded: false,
        deduplicated: false,
        eventType: body.eventType,
        storageStatus: 'not_enabled_live' as const,
      };
    }

    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(
      token,
      body.workspaceId,
    );
    if (!workspace) {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const member = await deps.governanceRepository.getMembership(token, workspace.id, userId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }

    if (body.projectId) {
      const proj = await deps.governanceRepository.getProjectByIdOrSlug(
        token,
        workspace.id,
        body.projectId,
      );
      if (!proj) {
        throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
    }

    const dedupKey = `${userId}:${body.eventType}:${workspace.id}:${body.projectId ?? '-'}:${body.errorCode ?? '-'}:${body.dedupWindowKey ?? '-'}`;
    if (checkRuntimeDedup(dedupKey, Date.now())) {
      return {
        recorded: false,
        deduplicated: true,
        eventType: body.eventType,
        storageStatus: 'live' as const,
      };
    }

    const metadata = sanitizeNotificationMetadata({
      workspaceName: workspace.name,
      workspaceSlug: workspace.slug,
      ...(body.component ? { component: body.component } : {}),
      ...(body.errorCode ? { errorCode: body.errorCode } : {}),
      ...(body.deviceName ? { deviceName: body.deviceName } : {}),
    });

    await deps.runtimeEventsDb.query(
      `insert into public.workspace_audit_events
         (workspace_id, actor_id, action, resource_type, resource_id, outcome, metadata, request_id)
       values ($1, $2, $3, $4, $5, 'success', $6::jsonb, $7)`,
      [
        workspace.id,
        userId,
        body.eventType,
        body.projectId ? 'project' : 'workspace',
        body.projectId ?? workspace.id,
        JSON.stringify(metadata),
        String(request.id).slice(0, 128),
      ],
    );

    return {
      recorded: true,
      deduplicated: false,
      eventType: body.eventType,
      storageStatus: 'live' as const,
    };
  });
}
