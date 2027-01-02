import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  BoundedMetricCollector,
  METRIC_REGISTRY,
  evaluateAlertRule,
  evaluateComponentHealth,
  evaluateEventBasedSlo,
  summarizeHistograms,
  type ComponentHealthStatus,
} from '@synclab/core';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { DbVerificationTracker } from '../monitoring/routes.js';
import type { GovernanceRepository } from '../workspaces/types.js';

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();

export interface ObservabilityRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly metricCollector?: BoundedMetricCollector;
  readonly dbVerification?: DbVerificationTracker;
  readonly authConfigured?: boolean;
  readonly postgresConfigured?: boolean;
  readonly collectionsConfigured?: boolean;
  readonly syncPushConfigured?: boolean;
}

const DB_VERIFICATION_TTL_MS = 300_000;
const PUSH_FRESHNESS_TTL_MS = 300_000;

interface ComponentHealthRow {
  readonly component: string;
  readonly displayName: string;
  readonly status: ComponentHealthStatus;
  readonly evidenceSource: string;
  readonly observedAt: string | null;
  readonly freshnessTtlMs: number;
  readonly reason: string;
  readonly latencyMs: number | null;
  readonly studioPath: string | null;
}

function summarizeApiRuntime(collector: BoundedMetricCollector) {
  const snap = collector.snapshot();
  let totalRequests = 0;
  let failedRequests = 0;
  for (const [key, count] of Object.entries(snap.counters)) {
    if (!key.startsWith('synclab.api.requests')) continue;
    totalRequests += count;
    if (key.includes('result_category=server_error')) {
      failedRequests += count;
    }
  }
  const apiHistograms = Object.entries(snap.histograms)
    .filter(([key]) => key.startsWith('synclab.api.request.duration'))
    .map(([, h]) => h);
  const summary = summarizeHistograms(apiHistograms);
  const p50LatencyMs = summary?.p50 !== null && summary?.p50 !== undefined ? Math.round(summary.p50) : null;
  const p95LatencyMs = summary?.p95 !== null && summary?.p95 !== undefined ? Math.round(summary.p95) : null;

  return {
    uptimeSeconds: Math.round(process.uptime() * 100) / 100,
    totalRequests: totalRequests > 0 ? totalRequests : null,
    failedRequests: totalRequests > 0 ? failedRequests : null,
    errorRate: totalRequests > 0 ? Math.round((failedRequests / totalRequests) * 1_000_000) / 1_000_000 : null,
    p50LatencyMs,
    p95LatencyMs,
    sampleCount: summary?.count ?? 0,
  };
}

/**
 * Authenticated Fastify endpoints for Phase 29 Observability Command Center (`OBS-001`, `OBS-017`, `OBS-023`).
 * Never exposes unrestricted SQL/PromQL or fabricates missing telemetry as zero.
 */
export function registerObservabilityRoutes(
  app: FastifyInstance,
  deps: ObservabilityRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };
  const collector = deps.metricCollector ?? new BoundedMetricCollector();

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'observability:read'
      | 'observability:inspect-metrics'
      | 'observability:inspect-health'
      | 'observability:manage-alerts',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'OBSERVABILITY_STORAGE_UNAVAILABLE',
        'Observability governance repository is not configured.',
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
      resourceType: 'sync',
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for observability resource.');
    }
  }

  app.get('/v1/projects/:projectId/observability/metrics', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'observability:inspect-metrics');
    return {
      projectId: params.data.projectId,
      registry: METRIC_REGISTRY,
      collectorStatus: 'not-configured',
      runtimeSource: 'fastify_process_local',
      observedAt: new Date().toISOString(),
      metricsSnapshot: collector.snapshot(),
      apiRuntimeStats: summarizeApiRuntime(collector),
    };
  });

  app.get('/v1/projects/:projectId/observability/health', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'observability:inspect-health');
    const nowMs = Date.now();
    const dbSnap = deps.dbVerification?.getSnapshot() ?? null;
    const dbVerifiedMs = dbSnap ? Date.parse(dbSnap.verifiedAt) : null;
    const snap = collector.snapshot();
    const pushCount = Object.entries(snap.counters)
      .filter(([key]) => key.startsWith('synclab.sync.push.attempts'))
      .reduce((sum, [, count]) => sum + count, 0);

    const components: ComponentHealthRow[] = [
      {
        component: 'fastify-api',
        displayName: 'Fastify API',
        status: evaluateComponentHealth(
          {
            component: 'fastify-api',
            rawStatus: 'healthy',
            observedAtMs: nowMs,
            freshnessTtlMs: 30_000,
            evidenceSource: 'process_runtime',
            reason: 'API process responded to request.',
          },
          nowMs,
        ),
        evidenceSource: 'process_runtime',
        observedAt: new Date(nowMs).toISOString(),
        freshnessTtlMs: 30_000,
        reason: 'API process responded to authenticated observability request.',
        latencyMs: null,
        studioPath: '/status',
      },
      {
        component: 'otel-collector',
        displayName: 'External OTel Collector',
        status: evaluateComponentHealth(
          {
            component: 'otel-collector',
            rawStatus: 'not-configured',
            observedAtMs: null,
            freshnessTtlMs: 30_000,
            evidenceSource: 'config',
            reason: 'Optional external OTLP collector not configured.',
          },
          nowMs,
        ),
        evidenceSource: 'config',
        observedAt: null,
        freshnessTtlMs: 30_000,
        reason: 'Optional external OTLP collector is not configured for this environment.',
        latencyMs: null,
        studioPath: null,
      },
      {
        component: 'postgresql-database',
        displayName: 'PostgreSQL Database',
        status: deps.postgresConfigured
          ? evaluateComponentHealth(
              {
                component: 'postgresql-database',
                rawStatus: dbSnap ? 'healthy' : 'unknown',
                observedAtMs:
                  dbVerifiedMs !== null && Number.isFinite(dbVerifiedMs) ? dbVerifiedMs : null,
                freshnessTtlMs: DB_VERIFICATION_TTL_MS,
                evidenceSource: dbSnap ? 'postgres_select_1' : 'pool_initialized_unverified',
                reason: dbSnap
                  ? `Verified via SELECT 1 (${dbSnap.latencyMs} ms).`
                  : 'Pool initialized; no live query probe recorded yet.',
              },
              nowMs,
            )
          : 'not-configured',
        evidenceSource: deps.postgresConfigured
          ? dbSnap
            ? 'postgres_select_1'
            : 'pool_initialized_unverified'
          : 'config',
        observedAt: dbSnap?.verifiedAt ?? null,
        freshnessTtlMs: DB_VERIFICATION_TTL_MS,
        reason: deps.postgresConfigured
          ? dbSnap
            ? `Direct PostgreSQL responded to SELECT 1 in ${dbSnap.latencyMs} ms.`
            : 'DATABASE_URL configured; verification probe has not succeeded yet.'
          : 'DATABASE_URL is not configured for direct PostgreSQL access.',
        latencyMs: dbSnap?.latencyMs ?? null,
        studioPath: '/status',
      },
      {
        component: 'supabase-auth',
        displayName: 'Authentication Verifier',
        status: deps.authConfigured ? 'unknown' : 'not-configured',
        evidenceSource: deps.authConfigured ? 'auth_config' : 'config',
        observedAt: null,
        freshnessTtlMs: 60_000,
        reason: deps.authConfigured
          ? 'Supabase Auth token verifier configured; this request passed bearer verification.'
          : 'Supabase Auth environment variables are not configured.',
        latencyMs: null,
        studioPath: '/status',
      },
      {
        component: 'collections-repository',
        displayName: 'Data Foundation',
        status: deps.collectionsConfigured ? 'unknown' : 'not-configured',
        evidenceSource: deps.collectionsConfigured ? 'repository_init' : 'config',
        observedAt: null,
        freshnessTtlMs: 60_000,
        reason: deps.collectionsConfigured
          ? 'Collection repository initialized; no live read/write probe executed here.'
          : 'Neither DATABASE_URL nor Supabase Auth is configured for collections.',
        latencyMs: null,
        studioPath: '/datasets',
      },
      {
        component: 'sync-engine',
        displayName: 'Push & Pull Sync',
        status: deps.syncPushConfigured
          ? pushCount > 0
            ? 'healthy'
            : 'unknown'
          : 'not-configured',
        evidenceSource: deps.syncPushConfigured
          ? pushCount > 0
            ? 'process_push_counter'
            : 'service_initialized_unobserved'
          : 'config',
        observedAt: pushCount > 0 ? new Date(nowMs).toISOString() : null,
        freshnessTtlMs: PUSH_FRESHNESS_TTL_MS,
        reason: deps.syncPushConfigured
          ? pushCount > 0
            ? `${pushCount} push attempt(s) observed in this API process.`
            : 'Sync push service initialized; no push attempts observed in this process yet.'
          : 'Direct PostgreSQL sync engine requires DATABASE_URL.',
        latencyMs: null,
        studioPath: '/sync',
      },
    ];

    return {
      projectId: params.data.projectId,
      observedAt: new Date(nowMs).toISOString(),
      components,
    };
  });

  app.post('/v1/projects/:projectId/observability/objectives/evaluate', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'observability:read');

    return evaluateEventBasedSlo({
      eligibleEvents: Number(body?.['eligibleEvents'] ?? 0),
      badEvents: Number(body?.['badEvents'] ?? 0),
      targetRatio: Number(body?.['targetRatio'] ?? 0.995),
    });
  });

  app.post('/v1/projects/:projectId/observability/alerts/evaluate', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'observability:manage-alerts');

    const value = body?.['value'];
    return {
      state: evaluateAlertRule(
        {
          ruleId: typeof body?.['ruleId'] === 'string' ? body['ruleId'] : 'custom',
          metricName:
            typeof body?.['metricName'] === 'string' ? body['metricName'] : 'synclab.queue.pending',
          op: body?.['op'] === 'gte' ? 'gte' : body?.['op'] === 'lt' ? 'lt' : 'gt',
          threshold: Number(body?.['threshold'] ?? 100),
          minSamples: Math.max(1, Number(body?.['minSamples'] ?? 1)),
          severity: 'warning',
        },
        {
          value: typeof value === 'number' && Number.isFinite(value) ? value : null,
          sampleCount: Number(body?.['sampleCount'] ?? 0),
        },
      ),
    };
  });
}
