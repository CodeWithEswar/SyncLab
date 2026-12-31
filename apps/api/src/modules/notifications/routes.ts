import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sanitizeNotificationPreferences, type NotificationBulkAction } from '@synclab/permissions';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import {
  notificationBulkSchema,
  notificationIdParamsSchema,
  notificationListQuerySchema,
  notificationMarkAllReadSchema,
  notificationPreferencesSchema,
} from './schemas.js';
import type { NotificationsRepository } from './types.js';

export interface NotificationRoutesDeps {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly repository: NotificationsRepository | null;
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
}
