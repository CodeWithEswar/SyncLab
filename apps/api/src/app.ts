import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { BoundedMetricCollector } from '@synclab/core';
import { isSupabaseAuthConfigured, type ApiConfig } from './env.js';
import { AppError, handleApiError, handleNotFound } from './errors.js';
import {
  PostgresClientManager,
  PostgresCollectionRepository,
  PostgresPullRepository,
  PostgresPushProcessor,
} from '@synclab/postgres-adapter';
import type { CollectionRepository } from '@synclab/storage-contracts';
import {
  createPrivilegedSupabaseClient,
  createUserSupabaseClient,
} from './infrastructure/supabase/client.js';
import {
  SupabaseTokenVerifier,
  type TokenVerifier,
} from './modules/auth/authentication/token-verifier.js';
import { createAuthenticateHook } from './modules/auth/middleware/authenticate.js';
import { AuthorizationService } from './modules/authorization/authorization-service.js';
import { registerBenchmarkRoutes } from './modules/benchmarks/routes.js';
import { registerCollectionRoutes } from './modules/collections/routes.js';
import { SupabaseCollectionRepository } from './modules/collections/supabase-collection-repository.js';
import {
  createDbVerificationTracker,
  registerMonitoringRoutes,
} from './modules/monitoring/routes.js';
import {
  registerCausalityRoutes,
  type CausalityQueryExecutor,
} from './modules/causality/routes.js';
import { registerCrdtRoutes, type CrdtQueryExecutor } from './modules/crdt/routes.js';
import {
  registerConflictRoutes,
  type ConflictDbExecutor,
} from './modules/conflicts/routes.js';
import {
  registerConsistencyRoutes,
  type ConsistencyDbExecutor,
} from './modules/consistency/routes.js';
import {
  registerDatasetRoutes,
  type DatasetDbExecutor,
} from './modules/datasets/routes.js';
import { registerDeviceRoutes } from './modules/devices/routes.js';
import {
  registerExperimentRoutes,
  type ExperimentDbExecutor,
} from './modules/experiments/routes.js';
import { registerNetworkRoutes, type NetworkDbExecutor } from './modules/network/routes.js';
import { registerObservabilityRoutes } from './modules/observability/routes.js';
import {
  registerOperationRoutes,
  type OperationQueryExecutor,
} from './modules/operations/routes.js';
import {
  registerSimulationRoutes,
  type SimulationQueryExecutor,
} from './modules/simulations/routes.js';
import {
  registerReplayRoutes,
  type ReplayDbExecutor,
} from './modules/replay/routes.js';
import { registerProtocolRoutes } from './modules/protocol/routes.js';
import { registerTopologyRoutes } from './modules/topology/routes.js';
import { registerSyncRoutes } from './modules/synchronization/routes.js';
import {
  PostgresSyncPushService,
  type SyncPushService,
} from './modules/synchronization/service.js';
import {
  SupabaseProfileRepository,
  type ProfileRepository,
} from './modules/profiles/profile-repository.js';
import { registerProfileRoutes } from './modules/profiles/routes.js';
import {
  DefaultSecurityEventRecorder,
  type SecurityEventRecorder,
} from './modules/security-events/security-event-recorder.js';
import { registerNotificationRoutes } from './modules/notifications/routes.js';
import { SupabaseNotificationsRepository } from './modules/notifications/supabase-notifications-repository.js';
import type { NotificationsRepository } from './modules/notifications/types.js';
import { registerWorkspaceRoutes } from './modules/workspaces/routes.js';
import { SupabaseGovernanceRepository } from './modules/workspaces/supabase-governance-repository.js';
import type { GovernanceRepository } from './modules/workspaces/types.js';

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
  readonly isShuttingDown?: () => boolean;
  /** Optional dependency injection overrides for deterministic tests. */
  readonly tokenVerifier?: TokenVerifier | null;
  readonly profileRepository?: ProfileRepository | null;
  readonly governanceRepository?: GovernanceRepository | null;
  readonly notificationsRepository?: NotificationsRepository | null;
  readonly collectionRepository?: CollectionRepository | null;
  readonly syncPushService?: SyncPushService | null;
  readonly operationsDb?: OperationQueryExecutor | null;
  readonly datasetsDb?: DatasetDbExecutor | null;
  readonly conflictsDb?: ConflictDbExecutor | null;
  readonly causalityDb?: CausalityQueryExecutor | null;
  readonly crdtDb?: CrdtQueryExecutor | null;
  readonly simulationsDb?: SimulationQueryExecutor | null;
  readonly networkDb?: NetworkDbExecutor | null;
  readonly experimentsDb?: ExperimentDbExecutor | null;
  readonly consistencyDb?: ConsistencyDbExecutor | null;
  readonly replayDb?: ReplayDbExecutor | null;
  readonly eventRecorder?: SecurityEventRecorder;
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
 */
export async function buildApp(
  config: ApiConfig,
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const isShuttingDown = options.isShuttingDown ?? (() => false);
  const allowedOrigins = new Set(config.CORS_ORIGINS);
  const authConfigured = isSupabaseAuthConfigured(config);

  const app = Fastify({
    bodyLimit: API_BODY_LIMIT_BYTES,
    requestTimeout: API_REQUEST_TIMEOUT_MS,
    connectionTimeout: API_REQUEST_TIMEOUT_MS,
    trustProxy: config.TRUST_PROXY,
    // Disable raw header pass-through so genReqId always sanitizes incoming IDs.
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

  // Process-local rate limit (document distributed store need before horizontal scaling).
  await app.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW_MS,
    errorResponseBuilder: () =>
      new AppError(
        429,
        'RATE_LIMIT_EXCEEDED',
        'Too many requests. Please slow down and try again.',
      ),
  });

  app.addHook('onSend', async (request, reply, payload) => {
    void reply.header('x-request-id', request.id);
    return payload;
  });

  app.setErrorHandler(handleApiError);
  app.setNotFoundHandler(handleNotFound);

  const privilegedClient = authConfigured ? createPrivilegedSupabaseClient(config) : null;
  const eventRecorder =
    options.eventRecorder ?? new DefaultSecurityEventRecorder(app.log, privilegedClient);
  const tokenVerifier =
    options.tokenVerifier !== undefined
      ? options.tokenVerifier
      : authConfigured
        ? new SupabaseTokenVerifier(createUserSupabaseClient(config))
        : null;
  const profileRepository =
    options.profileRepository !== undefined
      ? options.profileRepository
      : authConfigured
        ? new SupabaseProfileRepository(config)
        : null;

  const sslCa =
    config.DATABASE_SSL_CA ??
    (config.DATABASE_SSL_CA_PATH
      ? readFileSync(resolvePath(process.cwd(), config.DATABASE_SSL_CA_PATH), 'utf8')
      : undefined);

  const postgresManager =
    options.collectionRepository === undefined && config.DATABASE_URL
      ? new PostgresClientManager({
          connectionString: config.DATABASE_URL,
          ssl: config.DATABASE_SSL,
          ...(sslCa ? { sslCa } : {}),
        })
      : null;

  const dbVerification = createDbVerificationTracker();
  const metricCollector = new BoundedMetricCollector();

  app.addHook('onResponse', async (request, reply) => {
    try {
      const rawRoute = request.routeOptions?.url;
      const routeTemplate =
        typeof rawRoute === 'string' && rawRoute.length > 0 ? rawRoute : 'unmatched';
      const status = reply.statusCode;
      const resultCategory =
        status < 400 ? 'ok' : status < 500 ? 'client_error' : 'server_error';
      const elapsedMs = typeof reply.elapsedTime === 'number' ? reply.elapsedTime : null;

      metricCollector.increment('synclab.api.requests', 1, {
        component: 'fastify-api',
        route_template: routeTemplate,
        result_category: resultCategory,
      });
      if (elapsedMs !== null && Number.isFinite(elapsedMs) && elapsedMs >= 0) {
        metricCollector.observe('synclab.api.request.duration', elapsedMs, {
          component: 'fastify-api',
          route_template: routeTemplate,
          result_category: resultCategory,
        });
      }
      if (routeTemplate === '/v1/sync/push' && request.method === 'POST') {
        metricCollector.increment('synclab.sync.push.attempts', 1, {
          component: 'push-engine',
          result_category: resultCategory,
          execution_mode: 'live',
        });
        if (elapsedMs !== null && Number.isFinite(elapsedMs) && elapsedMs >= 0) {
          metricCollector.observe('synclab.sync.push.duration', elapsedMs, {
            component: 'push-engine',
            result_category: resultCategory,
          });
        }
      }
    } catch {
      // Telemetry failures must never affect API responses (OBS-012).
    }
  });

  if (postgresManager) {
    app.addHook('onClose', async () => {
      await postgresManager.close();
    });
    if (config.NODE_ENV !== 'test') {
      const probeStart = performance.now();
      void postgresManager
        .query('SELECT 1 AS ok')
        .then(() => {
          dbVerification.recordSuccess(performance.now() - probeStart);
        })
        .catch(() => {
          // Leave verification snapshot null so /ready honestly reports unverified.
        });
    }
  }

  const collectionRepository =
    options.collectionRepository !== undefined
      ? options.collectionRepository
      : postgresManager
        ? new PostgresCollectionRepository(postgresManager)
        : null;

  const collectionRepositoryFactory =
    options.collectionRepository === undefined && !postgresManager && authConfigured
      ? (accessToken: string) => new SupabaseCollectionRepository(config, accessToken)
      : null;

  const authenticate = createAuthenticateHook(tokenVerifier, eventRecorder);
  const authorization = new AuthorizationService(eventRecorder);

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
      const verifiedDb = dbVerification.getSnapshot();
      const checks: Record<string, DependencyCheck> = {
        runtime: {
          status: draining ? 'unavailable' : 'ready',
          required: true,
          detail: draining ? 'Server is shutting down.' : 'HTTP runtime initialized.',
        },
        auth: {
          status: tokenVerifier ? 'ready' : 'not_configured',
          required: false,
          detail: tokenVerifier
            ? 'Supabase Auth token verifier configured.'
            : 'Supabase Auth environment variables are not configured.',
        },
        database: {
          status: profileRepository ? 'ready' : 'not_configured',
          required: false,
          detail: profileRepository
            ? verifiedDb
              ? `Supabase PostgreSQL verified (${verifiedDb.latencyMs}ms at ${verifiedDb.verifiedAt}).`
              : 'User-scoped Supabase profile repository initialized (connection unverified).'
            : 'Database connection is not configured.',
        },
        collections: {
          status: collectionRepository || collectionRepositoryFactory ? 'ready' : 'not_configured',
          required: false,
          detail: postgresManager
            ? 'Direct PostgreSQL collection repository initialized.'
            : collectionRepositoryFactory
              ? 'User-scoped Supabase PostgREST collection repository initialized (RLS-enforced).'
              : collectionRepository
                ? 'Injected collection repository configured (test mode).'
                : 'Neither DATABASE_URL nor Supabase Auth is configured for collections.',
        },
        postgres: {
          status: postgresManager ? 'ready' : 'not_configured',
          required: false,
          detail: postgresManager
            ? verifiedDb
              ? `Direct PostgreSQL adapter pool verified (${verifiedDb.latencyMs}ms at ${verifiedDb.verifiedAt}).`
              : 'Direct PostgreSQL adapter pool initialized (connection unverified on /ready).'
            : 'DATABASE_URL is not configured. Direct PostgreSQL push/pull sync routes require DATABASE_URL.',
        },
      };

      const isReady = Object.values(checks).every(
        (check) => !check.required || check.status === 'ready',
      );

      return reply.status(isReady ? 200 : 503).send({
        status: isReady ? ('ready' as const) : ('not_ready' as const),
        service: 'synclab-api',
        version: API_VERSION,
        timestamp: new Date().toISOString(),
        checks,
      });
    },
  );

  registerMonitoringRoutes(app, {
    postgresManager,
    keepaliveSecret: config.KEEPALIVE_SECRET,
    dbVerification,
    publicSiteUrl: config.CORS_ORIGINS[0],
  });

  registerProfileRoutes(app, {
    authenticate,
    authorization,
    profileRepository,
    eventRecorder,
  });

  const governanceRepository =
    options.governanceRepository !== undefined
      ? options.governanceRepository
      : authConfigured
        ? new SupabaseGovernanceRepository(config, privilegedClient)
        : null;

  registerWorkspaceRoutes(app, {
    authenticate,
    authorization,
    repository: governanceRepository,
  });

  const notificationsRepository =
    options.notificationsRepository !== undefined
      ? options.notificationsRepository
      : authConfigured
        ? new SupabaseNotificationsRepository(config)
        : null;

  registerNotificationRoutes(app, {
    authenticate,
    repository: notificationsRepository,
    governanceRepository,
    runtimeEventsDb: postgresManager,
  });

  registerCollectionRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    collectionRepository,
    collectionRepositoryFactory,
  });

  registerProtocolRoutes(app, {
    authenticate,
    governanceRepository,
  });

  const syncPushService =
    options.syncPushService !== undefined
      ? options.syncPushService
      : postgresManager
        ? new PostgresSyncPushService(
            new PostgresPushProcessor(postgresManager),
            new PostgresPullRepository(postgresManager),
          )
        : null;

  registerSyncRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    syncPushService,
  });

  registerConsistencyRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.consistencyDb ?? postgresManager,
  });

  registerDeviceRoutes(app, {
    config,
    authenticate,
    authorization,
    governanceRepository,
  });

  registerTopologyRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
  });

  registerNetworkRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.networkDb ?? postgresManager,
  });

  registerExperimentRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.experimentsDb ?? postgresManager,
  });

  registerDatasetRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.datasetsDb ?? postgresManager,
  });

  registerConflictRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.conflictsDb ?? postgresManager,
  });

  registerCausalityRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.causalityDb ?? postgresManager,
  });

  registerCrdtRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.crdtDb ?? postgresManager,
  });

  registerOperationRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.operationsDb ?? postgresManager,
  });

  registerSimulationRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.simulationsDb ?? postgresManager,
  });

  registerReplayRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    postgresManager: options.replayDb ?? postgresManager,
  });

  registerObservabilityRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
    metricCollector,
    dbVerification,
    authConfigured: Boolean(tokenVerifier),
    postgresConfigured: Boolean(postgresManager),
    collectionsConfigured: Boolean(collectionRepository || collectionRepositoryFactory),
    syncPushConfigured: Boolean(syncPushService),
  });

  registerBenchmarkRoutes(app, {
    authenticate,
    authorization,
    governanceRepository,
  });

  return app;
}
