import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { FLAGSHIP_SCENARIOS } from '@synclab/core';
import {
  withTransaction,
  type DbExecutor,
  type TransactionConnector,
} from '@synclab/postgres-adapter';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

export type ExperimentDbExecutor = DbExecutor & TransactionConnector;

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();

const assertionInputSchema = z
  .object({
    assertionId: z.string().trim().min(1).max(120),
    type: z.string().trim().min(1).max(80),
    severity: z.enum(['critical', 'required', 'informational']),
    status: z.enum(['passed', 'failed', 'inconclusive', 'blocked', 'not-evaluated']),
    expected: z.string().max(300),
    actual: z.string().max(300),
    reason: z.string().max(500),
    evaluatedAt: z.string().optional(),
  })
  .strict();

const saveExperimentBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    scenarioId: z.string().trim().min(1).max(120),
    scenarioRevision: z.number().int().min(1).max(1000).default(1),
    planFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    executionMode: z.enum(['deterministic_simulation', 'live_laboratory']),
    lifecycle: z.string().trim().min(1).max(64),
    verdict: z.enum(['passed', 'failed', 'inconclusive', 'blocked', 'cancelled']),
    report: z.record(z.string(), z.unknown()).default({}),
    assertionResults: z.array(assertionInputSchema).max(50).default([]),
  })
  .strict();

export interface ExperimentRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: ExperimentDbExecutor | null;
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { code?: unknown }).code === '42P01') return true;
  const cause = (err as { cause?: unknown }).cause;
  return Boolean(cause && typeof cause === 'object' && (cause as { code?: unknown }).code === '42P01');
}

/**
 * Authenticated Fastify endpoints for Chaos Studio scenarios & experiment reports
 * (`CHAOS-001`, `CHAOS-031`, `CHAOS-033`).
 *
 * - Verifies workspace membership AND project ownership (`404` on mismatch).
 * - Persists only explicitly saved execution summaries, fingerprints, verdicts, and
 *   assertion evidence to `public.experiment_reports` & `public.experiment_assertion_results`.
 * - Records authoritative audit events (`chaos.experiment.saved`).
 * - Falls back honestly to `storageStatus: 'not_enabled_live'` if DB is absent or `42P01`.
 */
export function registerExperimentRoutes(
  app: FastifyInstance,
  deps: ExperimentRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    action: 'chaos:read-scenarios' | 'chaos:run-experiment' | 'chaos:inspect-evidence',
  ): Promise<{ workspaceId: string; projectId: string }> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'CHAOS_STORAGE_UNAVAILABLE',
        'Authoritative experiment storage is not configured.',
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
      resourceType: 'simulation',
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Insufficient permission for chaos experiment operation.',
      );
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspace.id,
      projectId,
    );
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    return { workspaceId: workspace.id, projectId: project.id };
  }

  app.get('/v1/projects/:projectId/scenarios', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, params.data.projectId, auth.userId, 'chaos:read-scenarios');
    return {
      projectId: params.data.projectId,
      scenarios: FLAGSHIP_SCENARIOS,
    };
  });

  app.get('/v1/projects/:projectId/experiments', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const scope = await requireAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'chaos:inspect-evidence',
    );

    if (!deps.postgresManager) {
      return { projectId: scope.projectId, runs: [], storageStatus: 'not_enabled_live' as const };
    }

    try {
      const res = await deps.postgresManager.query<Record<string, unknown>>(
        `SELECT run_id, scenario_id, scenario_revision, plan_fingerprint, execution_mode, lifecycle, verdict, report, created_by, completed_at
         FROM public.experiment_reports
         WHERE workspace_id = $1 AND project_id = $2
         ORDER BY completed_at DESC
         LIMIT 50`,
        [scope.workspaceId, scope.projectId],
      );
      return {
        projectId: scope.projectId,
        storageStatus: 'live' as const,
        runs: res.rows.map((r) => ({
          runId: String(r['run_id']),
          scenarioId: String(r['scenario_id']),
          scenarioRevision: Number(r['scenario_revision']),
          planFingerprint: String(r['plan_fingerprint']),
          executionMode: String(r['execution_mode']),
          lifecycle: String(r['lifecycle']),
          verdict: String(r['verdict']),
          report: r['report'],
          createdBy: String(r['created_by']),
          completedAt: toIso(r['completed_at']),
        })),
      };
    } catch (err) {
      if (isMissingTableError(err)) {
        return { projectId: scope.projectId, runs: [], storageStatus: 'not_enabled_live' as const };
      }
      throw err;
    }
  });

  app.post('/v1/projects/:projectId/experiments', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = saveExperimentBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid experiment report payload.',
      );
    }

    const scope = await requireAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'chaos:run-experiment',
    );

    const db = deps.postgresManager;
    if (!db) {
      throw new AppError(
        503,
        'CHAOS_STORAGE_UNAVAILABLE',
        'Authoritative PostgreSQL experiment storage is not configured in this runtime.',
      );
    }

    const runId = randomUUID();
    try {
      await withTransaction(db, { isolation: 'read committed' }, async (tx) => {
        await tx.query(
          `INSERT INTO public.experiment_reports
             (run_id, workspace_id, project_id, scenario_id, scenario_revision, plan_fingerprint, execution_mode, lifecycle, verdict, report, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
          [
            runId,
            scope.workspaceId,
            scope.projectId,
            body.data.scenarioId,
            body.data.scenarioRevision,
            body.data.planFingerprint,
            body.data.executionMode,
            body.data.lifecycle,
            body.data.verdict,
            JSON.stringify(body.data.report),
            auth.userId,
          ],
        );

        for (const a of body.data.assertionResults) {
          await tx.query(
            `INSERT INTO public.experiment_assertion_results
               (workspace_id, project_id, run_id, assertion_id, assertion_type, severity, status, expected, actual, reason)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              scope.workspaceId,
              scope.projectId,
              runId,
              a.assertionId,
              a.type,
              a.severity,
              a.status,
              a.expected,
              a.actual,
              a.reason,
            ],
          );
        }

        await tx.query(
          `INSERT INTO public.workspace_audit_events
             (workspace_id, actor_id, action, resource_type, resource_id, outcome, metadata, request_id)
           VALUES ($1, $2, 'chaos.experiment.saved', 'experiment', $3, 'success', $4::jsonb, $5)`,
          [
            scope.workspaceId,
            auth.userId,
            runId,
            JSON.stringify({
              projectId: scope.projectId,
              scenarioId: body.data.scenarioId,
              verdict: body.data.verdict,
              assertions: body.data.assertionResults.length,
            }),
            String(request.id).slice(0, 128),
          ],
        );
      });

      return reply.status(201).send({
        runId,
        storageStatus: 'live' as const,
      });
    } catch (err) {
      if (isMissingTableError(err)) {
        throw new AppError(
          503,
          'CHAOS_STORAGE_UNAVAILABLE',
          'PostgreSQL experiment tables are not yet migrated in this environment.',
        );
      }
      throw err;
    }
  });
}
