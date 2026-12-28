import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  METRIC_REGISTRY,
  evaluateAlertRule,
  evaluateComponentHealth,
  evaluateEventBasedSlo,
} from '@synclab/core';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();

export interface ObservabilityRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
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
    return {
      projectId: params.data.projectId,
      observedAt: new Date(nowMs).toISOString(),
      components: [
        {
          component: 'fastify-api',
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
        },
        {
          component: 'otel-collector',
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
        },
      ],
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
