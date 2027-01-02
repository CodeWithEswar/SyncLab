import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  SIM_0028_EVENTS,
  SIM_0028_MANIFEST,
  forkExperiment,
  validateReplayCompatibility,
} from '@synclab/core';
import type { DbExecutor } from '@synclab/postgres-adapter';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();

export type ReplayDbExecutor = Pick<DbExecutor, 'query'>;

export interface ReplayRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: ReplayDbExecutor | null;
}

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { code?: unknown }).code === '42P01') return true;
  const cause = (err as { cause?: unknown }).cause;
  return Boolean(cause && typeof cause === 'object' && (cause as { code?: unknown }).code === '42P01');
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/**
 * Authenticated Fastify endpoints for Phase 28 Time Machine & Replay (`TIME-001`, `TIME-018`, `TIME-023`, `TIME-026`).
 * Strictly sandboxed — never dispatches production side effects or mutates live records.
 */
export function registerReplayRoutes(app: FastifyInstance, deps: ReplayRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action: 'experiments:read' | 'experiments:verify' | 'experiments:fork',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'REPLAY_STORAGE_UNAVAILABLE',
        'Authoritative replay storage is not configured.',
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
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for replay operation.');
    }
  }

  app.get('/v1/projects/:projectId/replay/experiments', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'experiments:read');

    const sources: {
      sourceId: string;
      sourceKind: 'chaos_report' | 'simulation_session' | 'consistency_run' | 'sync_operations';
      name: string;
      status: string;
      eventCount: number;
      replayable: boolean;
      createdAt: string;
    }[] = [];

    let storageStatus: 'live' | 'not_enabled_live' = 'not_enabled_live';

    if (deps.postgresManager) {
      storageStatus = 'live';
      try {
        const chaosRes = await deps.postgresManager.query<Record<string, unknown>>(
          `SELECT run_id, scenario_id, verdict, completed_at
           FROM public.experiment_reports
           WHERE workspace_id = $1 AND project_id = $2
           ORDER BY completed_at DESC
           LIMIT 20`,
          [workspaceId, params.data.projectId],
        );
        for (const r of chaosRes.rows) {
          sources.push({
            sourceId: String(r['run_id']),
            sourceKind: 'chaos_report',
            name: String(r['scenario_id']),
            status: String(r['verdict']),
            eventCount: 0,
            replayable: true,
            createdAt: toIso(r['completed_at']),
          });
        }
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }

      try {
        const simRes = await deps.postgresManager.query<Record<string, unknown>>(
          `SELECT id, name, status, latest_checkpoint_seq, updated_at
           FROM public.simulation_sessions
           WHERE workspace_id = $1 AND project_id = $2 AND archived_at IS NULL
           ORDER BY updated_at DESC
           LIMIT 20`,
          [workspaceId, params.data.projectId],
        );
        for (const r of simRes.rows) {
          const cp = Number(r['latest_checkpoint_seq'] ?? 0);
          sources.push({
            sourceId: String(r['id']),
            sourceKind: 'simulation_session',
            name: String(r['name']),
            status: String(r['status']),
            eventCount: cp,
            replayable: cp > 0,
            createdAt: toIso(r['updated_at']),
          });
        }
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }

      try {
        const consRes = await deps.postgresManager.query<Record<string, unknown>>(
          `SELECT verification_id, comparison_mode, status, compared_records, started_at
           FROM public.consistency_runs
           WHERE workspace_id = $1 AND project_id = $2
           ORDER BY started_at DESC
           LIMIT 20`,
          [workspaceId, params.data.projectId],
        );
        for (const r of consRes.rows) {
          sources.push({
            sourceId: String(r['verification_id']),
            sourceKind: 'consistency_run',
            name: `Convergence (${String(r['comparison_mode'])})`,
            status: String(r['status']),
            eventCount: Number(r['compared_records'] ?? 0),
            replayable: true,
            createdAt: toIso(r['started_at']),
          });
        }
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }

      try {
        const opsRes = await deps.postgresManager.query<Record<string, unknown>>(
          `SELECT count(*)::int AS cnt, max(received_at) AS latest_at
           FROM public.sync_operations
           WHERE workspace_id = $1 AND project_id = $2`,
          [workspaceId, params.data.projectId],
        );
        const cnt = Number(opsRes.rows[0]?.['cnt'] ?? 0);
        if (cnt > 0 && opsRes.rows[0]?.['latest_at']) {
          sources.push({
            sourceId: `ops-${params.data.projectId}`,
            sourceKind: 'sync_operations',
            name: 'Project sync operation log',
            status: 'completed',
            eventCount: cnt,
            replayable: true,
            createdAt: toIso(opsRes.rows[0]['latest_at']),
          });
        }
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }
    }

    return {
      projectId: params.data.projectId,
      experiments: [SIM_0028_MANIFEST],
      recordedSources: sources,
      storageStatus,
    };
  });

  app.post('/v1/projects/:projectId/replay/verify', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'experiments:verify');

    const formatVersion = Number(body?.['formatVersion']);
    const engineVersion = typeof body?.['engineVersion'] === 'string' ? body['engineVersion'] : '';
    return validateReplayCompatibility({ formatVersion, engineVersion });
  });

  app.post('/v1/projects/:projectId/replay/fork', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'experiments:fork');

    const forkBoundarySequence = Number(body?.['forkBoundarySequence']);
    if (
      !Number.isInteger(forkBoundarySequence) ||
      forkBoundarySequence < 1 ||
      forkBoundarySequence > SIM_0028_EVENTS.length
    ) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid forkBoundarySequence (1..10) required.');
    }
    const forked = forkExperiment({
      parent: SIM_0028_MANIFEST,
      forkExperimentId: `SIM-0028-FORK-${forkBoundarySequence}`,
      forkName: `Fork of SIM-0028 @ event ${forkBoundarySequence}`,
      forkBoundarySequence,
      events: SIM_0028_EVENTS,
      createdAt: new Date().toISOString(),
    });

    let persistedLive = false;
    if (deps.postgresManager) {
      try {
        await deps.postgresManager.query(
          `INSERT INTO public.workspace_audit_events
             (workspace_id, actor_id, action, resource_type, resource_id, outcome, metadata, request_id)
           VALUES ($1, $2, 'replay.experiment.forked', 'replay_fork', $3, 'success', $4::jsonb, $5)`,
          [
            workspaceId,
            auth.userId,
            forked.manifest.experimentId,
            JSON.stringify({
              projectId: params.data.projectId,
              parentExperimentId: forked.manifest.parentExperimentId,
              forkBoundarySequence,
            }),
            request.id,
          ],
        );
        persistedLive = true;
      } catch (err) {
        if (!isMissingTableError(err)) throw err;
      }
    }

    return {
      manifest: forked.manifest,
      sharedEventCount: forked.sharedEvents.length,
      persistedLive,
    };
  });
}
