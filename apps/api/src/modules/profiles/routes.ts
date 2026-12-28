import type { FastifyInstance } from 'fastify';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { SecurityEventRecorder } from '../security-events/security-event-recorder.js';
import type { ProfileRepository } from './profile-repository.js';
import { updateProfileBodySchema } from './schemas.js';

export interface ProfileRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly profileRepository: ProfileRepository | null;
  readonly eventRecorder: SecurityEventRecorder;
}

const profileResponseSchema = {
  type: 'object',
  required: ['userId', 'identityProvider', 'profile'],
  additionalProperties: false,
  properties: {
    userId: { type: 'string' },
    identityProvider: { type: 'string' },
    profile: {
      type: 'object',
      required: ['id', 'displayName', 'avatarUrl', 'createdAt', 'updatedAt'],
      additionalProperties: false,
      properties: {
        id: { type: 'string' },
        displayName: { type: 'string' },
        avatarUrl: { type: ['string', 'null'] },
        createdAt: { type: 'string' },
        updatedAt: { type: 'string' },
      },
    },
  },
} as const;

export function registerProfileRoutes(app: FastifyInstance, deps: ProfileRouteDependencies): void {
  app.get(
    '/v1/me',
    {
      preHandler: [deps.authenticate],
      schema: {
        response: {
          200: profileResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = getAuthContext(request);
      const token = getVerifiedBearerToken(request);
      if (!auth || !token) {
        throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
      }

      deps.authorization.assertAllowed(request.id, {
        actorId: auth.userId,
        accessMode: 'authenticated',
        action: 'profile:read',
        resourceType: 'profile',
        resourceId: auth.userId,
        ownerId: auth.userId,
      });

      if (!deps.profileRepository) {
        throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Profile storage is not configured.');
      }

      const profile = await deps.profileRepository.ensureProfile(token, {
        userId: auth.userId,
        displayNameHint: auth.displayNameHint,
        avatarUrlHint: auth.avatarUrlHint,
      });

      return {
        userId: auth.userId,
        identityProvider: auth.identityProvider,
        profile,
      };
    },
  );

  app.patch(
    '/v1/me/profile',
    {
      preHandler: [deps.authenticate],
      config: {
        rateLimit: {
          max: 20,
          timeWindow: 60_000,
        },
      },
      schema: {
        response: {
          200: profileResponseSchema,
        },
      },
    },
    async (request) => {
      const auth = getAuthContext(request);
      const token = getVerifiedBearerToken(request);
      if (!auth || !token) {
        throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
      }

      const parsed = updateProfileBodySchema.safeParse(request.body);
      if (!parsed.success) {
        deps.eventRecorder.record({
          eventType: 'profile.update_rejected',
          actorId: auth.userId,
          requestId: request.id,
          outcome: 'denied',
          resourceType: 'profile',
          resourceId: auth.userId,
        });
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid profile update payload.');
      }

      deps.authorization.assertAllowed(request.id, {
        actorId: auth.userId,
        accessMode: 'authenticated',
        action: 'profile:update',
        resourceType: 'profile',
        resourceId: auth.userId,
        ownerId: auth.userId,
      });

      if (!deps.profileRepository) {
        throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Profile storage is not configured.');
      }

      const profile = await deps.profileRepository.updateProfile(token, auth.userId, parsed.data);
      deps.eventRecorder.record({
        eventType: 'profile.updated',
        actorId: auth.userId,
        requestId: request.id,
        outcome: 'success',
        resourceType: 'profile',
        resourceId: auth.userId,
      });

      return {
        userId: auth.userId,
        identityProvider: auth.identityProvider,
        profile,
      };
    },
  );
}
