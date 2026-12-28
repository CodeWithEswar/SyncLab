import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  ALGORITHM_ARENA_CATALOG,
  BUILTIN_BENCHMARK_DEFINITIONS,
  DEFAULT_BENCHMARK_SAFETY_BUDGET,
  DEFAULT_REGRESSION_POLICY,
  checkEnvironmentCompatibility,
  simulateWorkloadCapacity,
  validateBenchmarkDefinition,
  type BenchmarkDefinitionV1,
  type EnvironmentFingerprint,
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
const benchmarkRunParamsSchema = z
  .object({
    projectId: z.string().uuid(),
    benchmarkId: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,63}$/),
  })
  .strict();

const capacityBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    incomingOpsPerSec: z.number().finite().min(0).max(1_000_000),
    workers: z.number().int().min(0).max(1_000),
    workerCapacityPerSec: z.number().finite().min(0).max(1_000_000),
    durationSec: z.number().finite().min(0).max(86_400),
  })
  .strict();

const envFingerprintSchema = z
  .object({
    runtimeKind: z.enum(['node', 'browser', 'worker']),
    runtimeVersion: z.string().min(1).max(64),
    mode: z.enum([
      'algorithm_microbenchmark',
      'local_sqlite',
      'api_integration',
      'end_to_end_sync',
      'multi_device_concurrency',
      'network_resilience',
      'deterministic_simulation',
    ]),
    executionModel: z.enum(['closed_loop', 'open_loop']),
    cacheCondition: z.enum(['cold', 'warm', 'fresh_db', 'existing_dataset']),
    protocolVersion: z.string().min(1).max(32),
    datasetFingerprint: z.string().min(1).max(128),
    deviceCount: z.number().int().min(1).max(100),
    gitCommit: z.string().max(64).nullable(),
  })
  .strict();

const compareBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    baseline: z
      .object({
        environment: envFingerprintSchema,
        throughputOpsPerSec: z.number().finite().nonnegative().nullable(),
        p95Ms: z.number().finite().nonnegative().nullable(),
        peakHeapBytes: z.number().finite().nonnegative().nullable(),
        trials: z.number().int().min(0).max(1_000),
        correctnessPassed: z.boolean(),
      })
      .strict(),
    candidate: z
      .object({
        environment: envFingerprintSchema,
        throughputOpsPerSec: z.number().finite().nonnegative().nullable(),
        p95Ms: z.number().finite().nonnegative().nullable(),
        peakHeapBytes: z.number().finite().nonnegative().nullable(),
        trials: z.number().int().min(0).max(1_000),
        correctnessPassed: z.boolean(),
      })
      .strict(),
  })
  .strict();

const validateBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    definition: z.record(z.string(), z.unknown()),
  })
  .strict();

export interface BenchmarkRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Authenticated Fastify endpoints for Phase 30 Benchmark Studio (`BENCH-001`, `BENCH-014`, `BENCH-021`).
 * Never fakes server-side load-test execution when no isolated PG/runner is configured.
 */
export function registerBenchmarkRoutes(
  app: FastifyInstance,
  deps: BenchmarkRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'benchmark:read'
      | 'benchmark:inspect'
      | 'benchmark:create'
      | 'benchmark:compare'
      | 'benchmark:execute',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'BENCHMARK_STORAGE_UNAVAILABLE',
        'Benchmark governance repository is not configured.',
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
      resourceType: 'benchmark',
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for benchmark resource.');
    }
  }

  app.get('/v1/projects/:projectId/benchmarks', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'benchmark:read');

    return {
      projectId: params.data.projectId,
      definitions: BUILTIN_BENCHMARK_DEFINITIONS,
      arenaAlgorithms: ALGORITHM_ARENA_CATALOG,
      safetyBudget: DEFAULT_BENCHMARK_SAFETY_BUDGET,
      runnerStatus: 'not-configured',
    };
  });

  app.post('/v1/projects/:projectId/benchmarks/capacity', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = capacityBodySchema.safeParse(request.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'Invalid capacity parameters.');

    await requireAccess(token, body.data.workspaceId, auth.userId, 'benchmark:inspect');
    return {
      projectId: params.data.projectId,
      model: 'mathematical_demonstration',
      ...simulateWorkloadCapacity(body.data),
    };
  });

  app.post('/v1/projects/:projectId/benchmarks/validate', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = validateBodySchema.safeParse(request.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'Invalid validation payload.');

    await requireAccess(token, body.data.workspaceId, auth.userId, 'benchmark:create');
    const result = validateBenchmarkDefinition(
      body.data.definition as unknown as BenchmarkDefinitionV1,
    );
    return { projectId: params.data.projectId, ...result };
  });

  app.post('/v1/projects/:projectId/benchmark-comparisons', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = compareBodySchema.safeParse(request.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'Invalid comparison payload.');

    await requireAccess(token, body.data.workspaceId, auth.userId, 'benchmark:compare');

    const compat = checkEnvironmentCompatibility(
      body.data.baseline.environment as EnvironmentFingerprint,
      body.data.candidate.environment as EnvironmentFingerprint,
    );
    const ratio = (b: number | null, c: number | null): number | null =>
      b !== null && c !== null && b > 0 ? (c - b) / b : null;

    const throughputRatio = ratio(
      body.data.baseline.throughputOpsPerSec,
      body.data.candidate.throughputOpsPerSec,
    );
    const p95Ratio = ratio(body.data.baseline.p95Ms, body.data.candidate.p95Ms);
    const memRatio = ratio(body.data.baseline.peakHeapBytes, body.data.candidate.peakHeapBytes);

    let verdict:
      | 'improved'
      | 'within_tolerance'
      | 'confirmed_policy_violation'
      | 'incompatible'
      | 'insufficient_evidence' = 'within_tolerance';
    const findings: string[] = [];

    if (!compat.compatible) {
      verdict = 'incompatible';
      findings.push(...compat.reasons);
    } else if (!body.data.candidate.correctnessPassed) {
      verdict = 'confirmed_policy_violation';
      findings.push('Correctness failure invalidates performance acceptance (BENCH-027).');
    } else if (
      body.data.baseline.trials < DEFAULT_REGRESSION_POLICY.minTrialsForSignificance ||
      body.data.candidate.trials < DEFAULT_REGRESSION_POLICY.minTrialsForSignificance
    ) {
      verdict = 'insufficient_evidence';
      findings.push(
        `Minimum ${DEFAULT_REGRESSION_POLICY.minTrialsForSignificance} trials required per run.`,
      );
    } else {
      let violated = false;
      if (
        throughputRatio !== null &&
        throughputRatio < -DEFAULT_REGRESSION_POLICY.maxThroughputDropRatio
      ) {
        violated = true;
        findings.push(
          `Throughput dropped ${(Math.abs(throughputRatio) * 100).toFixed(1)}% (limit 10.0%).`,
        );
      }
      if (p95Ratio !== null && p95Ratio > DEFAULT_REGRESSION_POLICY.maxP95IncreaseRatio) {
        violated = true;
        findings.push(`P95 latency increased +${(p95Ratio * 100).toFixed(1)}% (limit +15.0%).`);
      }
      if (memRatio !== null && memRatio > DEFAULT_REGRESSION_POLICY.maxMemoryIncreaseRatio) {
        violated = true;
        findings.push(`Peak heap increased +${(memRatio * 100).toFixed(1)}% (limit +20.0%).`);
      }
      if (violated) verdict = 'confirmed_policy_violation';
      else if (throughputRatio !== null && throughputRatio > 0.05) verdict = 'improved';
    }

    return {
      projectId: params.data.projectId,
      verdict,
      compatibility: compat,
      throughputRatioDelta: throughputRatio,
      p95RatioDelta: p95Ratio,
      memoryRatioDelta: memRatio,
      policy: DEFAULT_REGRESSION_POLICY,
      findings,
    };
  });

  app.post('/v1/projects/:projectId/benchmarks/:benchmarkId/runs', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = benchmarkRunParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid route parameters.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_BODY', 'Valid workspaceId required.');
    }

    await requireAccess(token, workspaceId, auth.userId, 'benchmark:execute');

    throw new AppError(
      503,
      'BENCHMARK_RUNNER_UNAVAILABLE',
      'Isolated server-side benchmark runner and PostgreSQL persistence are not configured in this environment.',
    );
  });
}
