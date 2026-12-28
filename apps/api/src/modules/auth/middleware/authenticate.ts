import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../../../errors.js';
import type { SecurityEventRecorder } from '../../security-events/security-event-recorder.js';
import type { TokenVerifier } from '../authentication/token-verifier.js';

/**
 * Minimal verified identity context attached to authenticated Fastify requests.
 * Raw tokens are intentionally excluded from this context object.
 */
export interface AuthenticatedRequestContext {
  readonly userId: string;
  readonly requestId: string;
  readonly identityProvider: string;
  readonly displayNameHint: string | null;
  readonly avatarUrlHint: string | null;
  readonly email: string | null;
}

const requestAuthMap = new WeakMap<FastifyRequest, AuthenticatedRequestContext>();
const requestTokenMap = new WeakMap<FastifyRequest, string>();

export function getAuthContext(request: FastifyRequest): AuthenticatedRequestContext | undefined {
  return requestAuthMap.get(request);
}

export function getVerifiedBearerToken(request: FastifyRequest): string | undefined {
  return requestTokenMap.get(request);
}

function extractBearerToken(headerValue: string | string[] | undefined): string | null {
  if (typeof headerValue !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(headerValue.trim());
  const token = match?.[1];
  if (!token || token.length < 16 || token.length > 4096) return null;
  return token;
}

/**
 * Creates a reusable Fastify preHandler enforcing verified bearer authentication.
 */
export function createAuthenticateHook(
  tokenVerifier: TokenVerifier | null,
  eventRecorder: SecurityEventRecorder,
) {
  return async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    if (!tokenVerifier) {
      throw new AppError(
        503,
        'AUTH_UNAVAILABLE',
        'Authentication infrastructure is not configured.',
      );
    }

    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      eventRecorder.record({
        eventType: 'auth.verification_failed',
        requestId: request.id,
        outcome: 'denied',
      });
      throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    }

    const result = await tokenVerifier.verifyAccessToken(token);
    if (!result.ok) {
      eventRecorder.record({
        eventType: 'auth.verification_failed',
        requestId: request.id,
        outcome: result.reason === 'unavailable' ? 'failure' : 'denied',
      });

      if (result.reason === 'unavailable') {
        throw new AppError(
          503,
          'AUTH_UNAVAILABLE',
          'Authentication provider is temporarily unavailable.',
        );
      }
      if (result.reason === 'expired_token') {
        throw new AppError(401, 'SESSION_EXPIRED', 'Your session has expired. Sign in again.');
      }
      throw new AppError(401, 'INVALID_TOKEN', 'Authentication credentials are invalid.');
    }

    requestAuthMap.set(request, {
      userId: result.identity.userId,
      requestId: request.id,
      identityProvider: result.identity.identityProvider,
      displayNameHint: result.identity.displayNameHint,
      avatarUrlHint: result.identity.avatarUrlHint,
      email: result.identity.email,
    });
    requestTokenMap.set(request, token);
  };
}
