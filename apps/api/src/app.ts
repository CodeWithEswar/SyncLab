import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import type { ApiConfig } from './env.js';
import { handleApiError, handleNotFound } from './errors.js';

export const API_VERSION = '0.1.0';
export const API_BODY_LIMIT_BYTES = 1_048_576; // 1 MiB
export const API_REQUEST_TIMEOUT_MS = 15_000;
const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;

export interface DependencyCheck {
  readonly status: 'ready' | 'not_configured' | 'unavailable';
  readonly required: boolean;
  readonly detail: string;
}

export interface BuildAppOptions {
  /**
   * Callback reporting whether the process is currently draining for shutdown.
   */
  readonly isShuttingDown?: () => boolean;
}

function resolveRequestId(rawHeader: string | string[] | undefined): string {
  const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (typeof candidate === 'string' && SAFE_REQUEST_ID_PATTERN.test(candidate)) {
    return candidate;
  }
  return randomUUID();
}

const healthResponseSchema = {
  type: 'object',
  required: ['status', 'service', 'version', 'uptimeSeconds', 'timestamp'],
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['ok'] },
    service: { type: 'string' },
    version: { type: 'string' },
    uptimeSeconds: { type: 'number' },
    timestamp: { type: 'string' },
  },
} as const;

const readyResponseSchema = {
  type: 'object',
  required: ['status', 'service', 'version', 'timestamp', 'checks'],
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['ready', 'not_ready'] },
    service: { type: 'string' },
    version: { type: 'string' },
    timestamp: { type: 'string' },
    checks: {
      type: 'object',
      additionalProperties: {
        type: 'object',
        required: ['status', 'required', 'detail'],
        additionalProperties: false,
        properties: {
          status: { type: 'string', enum: ['ready', 'not_configured', 'unavailable'] },
          required: { type: 'boolean' },
          detail: { type: 'string' },
        },
      },
    },
  },
} as const;

/**
 * Constructs and configures the SyncLab Fastify instance without binding a port.
 * Separating construction from startup enables deterministic route tests via inject().
 */
export async function buildApp(
  config: ApiConfig,
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const isShuttingDown = options.isShuttingDown ?? (() => false);
  const allowedOrigins = new Set(config.CORS_ORIGINS);

  const app = Fastify({
    bodyLimit: API_BODY_LIMIT_BYTES,
    requestTimeout: API_REQUEST_TIMEOUT_MS,
    connectionTimeout: API_REQUEST_TIMEOUT_MS,
    // Disable Fastify's raw header pass-through so genReqId always sanitizes incoming IDs.
    requestIdHeader: false,
    genReqId: (req) => resolveRequestId(req.headers['x-request-id']),
    logger: {
      level: config.NODE_ENV === 'test' ? 'silent' : config.LOG_LEVEL,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-api-key"]',
          'res.headers["set-cookie"]',
        ],
        censor: '[REDACTED]',
      },
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    hsts: config.NODE_ENV === 'production',
  });

  await app.register(cors, {
    origin: (origin, callback) => {
      // Allow non-browser requests with no Origin header (e.g., curl, health checks).
      if (!origin) {
        callback(null, false);
        return;
      }
      callback(null, allowedOrigins.has(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });

  app.addHook('onSend', async (request, reply, payload) => {
    void reply.header('x-request-id', request.id);
    return payload;
  });

  app.setErrorHandler(handleApiError);
  app.setNotFoundHandler(handleNotFound);

  app.get(
    '/health',
    {
      schema: {
        response: {
          200: healthResponseSchema,
        },
      },
    },
    async () => ({
      status: 'ok' as const,
      service: 'synclab-api',
      version: API_VERSION,
      uptimeSeconds: Math.round(process.uptime() * 100) / 100,
      timestamp: new Date().toISOString(),
    }),
  );

  app.get(
    '/ready',
    {
      schema: {
        response: {
          200: readyResponseSchema,
          503: readyResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      const draining = isShuttingDown();
      const checks: Record<string, DependencyCheck> = {
        runtime: {
          status: draining ? 'unavailable' : 'ready',
          required: true,
          detail: draining ? 'Server is shutting down.' : 'HTTP runtime initialized.',
        },
        // Explicitly report database as not configured until the Supabase phase.
        database: {
          status: 'not_configured',
          required: false,
          detail: 'Database connection is not initialized in Phase 01.',
        },
      };

      const isReady = Object.values(checks).every(
        (check) => !check.required || check.status === 'ready',
      );

      const body = {
        status: isReady ? ('ready' as const) : ('not_ready' as const),
        service: 'synclab-api',
        version: API_VERSION,
        timestamp: new Date().toISOString(),
        checks,
      };

      return reply.status(isReady ? 200 : 503).send(body);
    },
  );

  return app;
}
