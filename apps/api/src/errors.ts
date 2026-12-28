import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

export interface ApiErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly requestId: string;
  };
}

/**
 * Explicit application error with safe client-facing code and HTTP status.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function buildErrorBody(code: string, message: string, requestId: string): ApiErrorBody {
  return {
    error: {
      code,
      message,
      requestId,
    },
  };
}

function isFastifyError(error: unknown): error is FastifyError {
  return typeof error === 'object' && error !== null && 'statusCode' in error;
}

/**
 * Centralized Fastify error handler returning safe, uniform JSON error bodies
 * without leaking stack traces or internal implementation details.
 */
export function handleApiError(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  const requestId = request.id;

  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      request.log.error({ err: error, code: error.code }, 'Application error');
    } else {
      request.log.warn({ err: error, code: error.code }, 'Client error');
    }
    void reply.status(error.statusCode).send(buildErrorBody(error.code, error.message, requestId));
    return;
  }

  if (isFastifyError(error)) {
    if (error.validation) {
      request.log.warn({ validation: error.validation }, 'Request validation failed');
      void reply
        .status(400)
        .send(buildErrorBody('VALIDATION_ERROR', 'Request validation failed.', requestId));
      return;
    }

    const statusCode =
      typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 600
        ? error.statusCode
        : 500;

    if (statusCode === 413) {
      void reply
        .status(413)
        .send(
          buildErrorBody('PAYLOAD_TOO_LARGE', 'Request body exceeds the allowed limit.', requestId),
        );
      return;
    }

    if (statusCode < 500) {
      request.log.warn({ err: error, statusCode }, 'Request error');
      void reply
        .status(statusCode)
        .send(
          buildErrorBody(error.code || 'BAD_REQUEST', error.message || 'Bad request.', requestId),
        );
      return;
    }
  }

  request.log.error({ err: error }, 'Unhandled server error');
  void reply
    .status(500)
    .send(
      buildErrorBody('INTERNAL_SERVER_ERROR', 'An unexpected server error occurred.', requestId),
    );
}

/**
 * Uniform 404 handler for unknown API routes.
 */
export function handleNotFound(request: FastifyRequest, reply: FastifyReply): void {
  void reply
    .status(404)
    .send(
      buildErrorBody(
        'NOT_FOUND',
        `Route ${request.method} ${request.url.split('?')[0] ?? ''} was not found.`,
        request.id,
      ),
    );
}
