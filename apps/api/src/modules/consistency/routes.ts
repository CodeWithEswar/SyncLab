import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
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

export type ConsistencyDbExecutor = DbExecutor & TransactionConnector;

const projectIdParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const runIdParamsSchema = z
  .object({ projectId: z.string().uuid(), runId: z.string().uuid() })
  .strict();

const comparisonModeSchema = z.enum([
  'authoritative-replica-state',
  'local-working-state',
  'crdt-internal-state',
  'projected-application-state',
  'replication-metadata',
]);

const verifyBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    comparisonMode: comparisonModeSchema,
    comparisonBoundary: z.string().min(1).max(128).nullable().optional(),
  })
  .strict();

const saveManifestSchema = z
  .object({
    replicaId: z.string().trim().min(1).max(128),
    comparisonMode: comparisonModeSchema,
    schemaVersion: z.number().int().min(1).default(1),
    stateFormatVersion: z.number().int().min(1).default(1),
    hashFormatVersion: z.number().int().min(1).default(1),
    treeFormatVersion: z.number().int().min(1).default(1),
    capturedCheckpoint: z.string().trim().min(1).max(128),
    capturedGeneration: z.number().int().min(0).default(1),
    recordCount: z.number().int().min(0),
    tombstoneCount: z.number().int().min(0),
    rootFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

const saveFindingSchema = z
  .object({
    classification: z.string().trim().min(1).max(80),
    severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
    collectionId: z.string().max(128).nullable().optional(),
    recordId: z.string().max(256).nullable().optional(),
    explanation: z.string().max(600),
    recommendedAction: z.string().trim().min(1).max(80),
    safeToAutoReconcile: z.boolean().default(false),
  })
  .strict();

const saveRunBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    comparisonMode: comparisonModeSchema,
    comparisonBoundary: z.string().min(1).max(128).nullable().optional(),
    lifecycle: z
      .enum([
        'queued',
        'capturing',
        'comparing',
        'classifying',
        'planning',
        'reconciling',
        'reverifying',
        'completed',
        'cancelled',
        'failed',
        'inconclusive',
      ])
      .default('completed'),
    status: z.enum([
      'equivalent',
      'expected_lag',
      'pending_local_changes',
      'divergent',
      'incompatible',
      'integrity_violation',
      'inconclusive',
      'unavailable',
      'stale',
    ]),
    quiescenceStatus: z.string().trim().min(1).max(80),
    visitedNodes: z.number().int().min(0),
    excludedBranches: z.number().int().min(0),
    comparedRecords: z.number().int().min(0),
    stale: z.boolean().default(false),
    summary: z.string().max(600),
    manifests: z.array(saveManifestSchema).max(16).default([]),
    findings: z.array(saveFindingSchema).max(200).default([]),
  })
  .strict();

const reconcileBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    verificationId: z.string().uuid(),
    planId: z.string().uuid(),
  })
  .strict();

export interface ConsistencyRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: ConsistencyDbExecutor | null;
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
 * Authenticated Fastify routes for Phase 20 consistency & convergence inspection (`CONS-027`, `CONS-036`).
 * Returns 404 to conceal non-member workspaces or mismatched projects, and falls back honestly
 * to `not_enabled_live` / 503 when PG consistency storage is not configured or migrations are absent.
 */
export function registerConsistencyRoutes(
  app: FastifyInstance,
  deps: ConsistencyRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireProjectAccess(
    token: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    action:
      | 'consistency:read'
      | 'consistency:verify'
      | 'consistency:reconcile'
      | 'consistency:inspect-manifest'
      | 'consistency:inspect-findings',
  ): Promise<{ workspaceId: string; projectId: string }> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'CONSISTENCY_UNAVAILABLE',
        'Consistency verification storage is not configured in this runtime.',
      );
    }
    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, workspaceId);
    if (!workspace) {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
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
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for consistency operation.');
    }
    return { workspaceId: workspace.id, projectId };
  }

  app.post('/v1/projects/:projectId/consistency/verify', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = verifyBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid consistency verification request.',
      );
    }

    await requireProjectAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'consistency:verify',
    );

    throw new AppError(
      503,
      'CONSISTENCY_STORAGE_UNAVAILABLE',
      'Server-side snapshot Merkle verification is not enabled in this runtime; run verification from Convergence Studio and save the summary run.',
    );
  });

  app.get('/v1/projects/:projectId/consistency/runs', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const scope = await requireProjectAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'consistency:read',
    );

    if (!deps.postgresManager) {
      return {
        projectId: scope.projectId,
        runs: [],
        storageStatus: 'not_enabled_live' as const,
      };
    }

    try {
      const res = await deps.postgresManager.query<Record<string, unknown>>(
        `SELECT verification_id, comparison_mode, comparison_boundary, lifecycle, status,
                quiescence_status, visited_nodes, excluded_branches, compared_records,
                finding_count, stale, summary, started_at, completed_at
         FROM public.consistency_runs
         WHERE workspace_id = $1 AND project_id = $2
         ORDER BY started_at DESC
         LIMIT 50`,
        [scope.workspaceId, scope.projectId],
      );
      return {
        projectId: scope.projectId,
        storageStatus: 'live' as const,
        runs: res.rows.map((r) => ({
          verificationId: String(r['verification_id']),
          comparisonMode: String(r['comparison_mode']),
          comparisonBoundary:
            r['comparison_boundary'] === null ? null : String(r['comparison_boundary']),
          lifecycle: String(r['lifecycle']),
          status: String(r['status']),
          quiescenceStatus: String(r['quiescence_status']),
          visitedNodes: Number(r['visited_nodes']),
          excludedBranches: Number(r['excluded_branches']),
          comparedRecords: Number(r['compared_records']),
          findingCount: Number(r['finding_count']),
          stale: Boolean(r['stale']),
          summary: String(r['summary']),
          startedAt: toIso(r['started_at']),
          completedAt: r['completed_at'] === null ? null : toIso(r['completed_at']),
        })),
      };
    } catch (err) {
      if (isMissingTableError(err)) {
        return {
          projectId: scope.projectId,
          runs: [],
          storageStatus: 'not_enabled_live' as const,
        };
      }
      throw err;
    }
  });

  app.post('/v1/projects/:projectId/consistency/runs', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = saveRunBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid consistency run payload.',
      );
    }

    const scope = await requireProjectAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'consistency:verify',
    );

    const project = await deps.governanceRepository?.getProjectByIdOrSlug(
      token,
      scope.workspaceId,
      scope.projectId,
    );
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }

    const db = deps.postgresManager;
    if (!db) {
      throw new AppError(
        503,
        'CONSISTENCY_STORAGE_UNAVAILABLE',
        'Authoritative PostgreSQL consistency storage is not configured in this runtime.',
      );
    }

    const verificationId = randomUUID();
    const nowIso = new Date().toISOString();
    try {
      await withTransaction(db, { isolation: 'read committed' }, async (tx) => {
        await tx.query(
          `INSERT INTO public.consistency_runs
             (verification_id, workspace_id, project_id, comparison_mode, comparison_boundary,
              lifecycle, status, quiescence_status, visited_nodes, excluded_branches,
              compared_records, finding_count, stale, summary, started_at, completed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          [
            verificationId,
            scope.workspaceId,
            project.id,
            body.data.comparisonMode,
            body.data.comparisonBoundary ?? null,
            body.data.lifecycle,
            body.data.status,
            body.data.quiescenceStatus,
            body.data.visitedNodes,
            body.data.excludedBranches,
            body.data.comparedRecords,
            body.data.findings.length,
            body.data.stale,
            body.data.summary,
            nowIso,
            nowIso,
          ],
        );

        for (const m of body.data.manifests) {
          await tx.query(
            `INSERT INTO public.consistency_manifests
               (manifest_id, workspace_id, project_id, replica_id, comparison_mode,
                schema_version, state_format_version, hash_format_version, tree_format_version,
                captured_checkpoint, captured_generation, record_count, tombstone_count,
                root_fingerprint, captured_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
            [
              randomUUID(),
              scope.workspaceId,
              project.id,
              m.replicaId,
              m.comparisonMode,
              m.schemaVersion,
              m.stateFormatVersion,
              m.hashFormatVersion,
              m.treeFormatVersion,
              m.capturedCheckpoint,
              m.capturedGeneration,
              m.recordCount,
              m.tombstoneCount,
              m.rootFingerprint,
              nowIso,
            ],
          );
        }

        for (const f of body.data.findings) {
          await tx.query(
            `INSERT INTO public.consistency_findings
               (finding_id, workspace_id, project_id, verification_id, classification,
                severity, collection_id, record_id, explanation, recommended_action,
                safe_to_auto_reconcile)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              randomUUID(),
              scope.workspaceId,
              project.id,
              verificationId,
              f.classification,
              f.severity,
              f.collectionId ?? null,
              f.recordId ?? null,
              f.explanation,
              f.recommendedAction,
              f.safeToAutoReconcile,
            ],
          );
        }

        await tx.query(
          `INSERT INTO public.workspace_audit_events
             (workspace_id, actor_id, action, resource_type, resource_id, outcome, metadata, request_id)
           VALUES ($1, $2, 'consistency.verification.saved', 'consistency_run', $3, 'success', $4::jsonb, $5)`,
          [
            scope.workspaceId,
            auth.userId,
            verificationId,
            JSON.stringify({
              projectId: project.id,
              status: body.data.status,
              comparisonMode: body.data.comparisonMode,
              findingCount: body.data.findings.length,
              manifestCount: body.data.manifests.length,
            }),
            request.id,
          ],
        );
      });
    } catch (err) {
      if (isMissingTableError(err)) {
        throw new AppError(
          503,
          'CONSISTENCY_STORAGE_UNAVAILABLE',
          'Phase 20 consistency tables are not enabled in this database yet.',
        );
      }
      throw err;
    }

    return reply.status(201).send({
      verificationId,
      projectId: project.id,
      status: body.data.status,
      savedAt: nowIso,
      storageStatus: 'live' as const,
    });
  });

  app.get('/v1/projects/:projectId/consistency/runs/:runId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = runIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId or runId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const scope = await requireProjectAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'consistency:read',
    );

    if (!deps.postgresManager) {
      throw new AppError(404, 'VERIFICATION_RUN_NOT_FOUND', 'Verification run not found.');
    }

    try {
      const res = await deps.postgresManager.query<Record<string, unknown>>(
        `SELECT verification_id, comparison_mode, comparison_boundary, lifecycle, status,
                quiescence_status, visited_nodes, excluded_branches, compared_records,
                finding_count, stale, summary, started_at, completed_at
         FROM public.consistency_runs
         WHERE workspace_id = $1 AND project_id = $2 AND verification_id = $3
         LIMIT 1`,
        [scope.workspaceId, scope.projectId, params.data.runId],
      );
      const r = res.rows[0];
      if (!r) {
        throw new AppError(404, 'VERIFICATION_RUN_NOT_FOUND', 'Verification run not found.');
      }
      return {
        run: {
          verificationId: String(r['verification_id']),
          comparisonMode: String(r['comparison_mode']),
          comparisonBoundary:
            r['comparison_boundary'] === null ? null : String(r['comparison_boundary']),
          lifecycle: String(r['lifecycle']),
          status: String(r['status']),
          quiescenceStatus: String(r['quiescence_status']),
          visitedNodes: Number(r['visited_nodes']),
          excludedBranches: Number(r['excluded_branches']),
          comparedRecords: Number(r['compared_records']),
          findingCount: Number(r['finding_count']),
          stale: Boolean(r['stale']),
          summary: String(r['summary']),
          startedAt: toIso(r['started_at']),
          completedAt: r['completed_at'] === null ? null : toIso(r['completed_at']),
        },
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (isMissingTableError(err)) {
        throw new AppError(404, 'VERIFICATION_RUN_NOT_FOUND', 'Verification run not found.');
      }
      throw err;
    }
  });

  app.get('/v1/projects/:projectId/consistency/runs/:runId/findings', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = runIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId or runId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const scope = await requireProjectAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'consistency:inspect-findings',
    );

    if (!deps.postgresManager) {
      return {
        runId: params.data.runId,
        findings: [],
      };
    }

    try {
      const res = await deps.postgresManager.query<Record<string, unknown>>(
        `SELECT finding_id, classification, severity, collection_id, record_id,
                explanation, recommended_action, safe_to_auto_reconcile
         FROM public.consistency_findings
         WHERE workspace_id = $1 AND project_id = $2 AND verification_id = $3
         ORDER BY severity ASC`,
        [scope.workspaceId, scope.projectId, params.data.runId],
      );
      return {
        runId: params.data.runId,
        findings: res.rows.map((r) => ({
          findingId: String(r['finding_id']),
          classification: String(r['classification']),
          severity: String(r['severity']),
          collectionId: r['collection_id'] === null ? null : String(r['collection_id']),
          recordId: r['record_id'] === null ? null : String(r['record_id']),
          explanation: String(r['explanation']),
          recommendedAction: String(r['recommended_action']),
          safeToAutoReconcile: Boolean(r['safe_to_auto_reconcile']),
        })),
      };
    } catch (err) {
      if (isMissingTableError(err)) {
        return { runId: params.data.runId, findings: [] };
      }
      throw err;
    }
  });

  app.get('/v1/projects/:projectId/consistency/manifests', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const scope = await requireProjectAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'consistency:inspect-manifest',
    );

    if (!deps.postgresManager) {
      return {
        projectId: scope.projectId,
        manifests: [],
        storageStatus: 'not_enabled_live' as const,
      };
    }

    try {
      const res = await deps.postgresManager.query<Record<string, unknown>>(
        `SELECT manifest_id, replica_id, comparison_mode, schema_version,
                captured_checkpoint, captured_generation, record_count,
                tombstone_count, root_fingerprint, captured_at
         FROM public.consistency_manifests
         WHERE workspace_id = $1 AND project_id = $2
         ORDER BY captured_at DESC
         LIMIT 50`,
        [scope.workspaceId, scope.projectId],
      );
      return {
        projectId: scope.projectId,
        storageStatus: 'live' as const,
        manifests: res.rows.map((r) => ({
          manifestId: String(r['manifest_id']),
          replicaId: String(r['replica_id']),
          comparisonMode: String(r['comparison_mode']),
          schemaVersion: Number(r['schema_version']),
          capturedCheckpoint: String(r['captured_checkpoint']),
          capturedGeneration: Number(r['captured_generation']),
          recordCount: Number(r['record_count']),
          tombstoneCount: Number(r['tombstone_count']),
          rootFingerprint: String(r['root_fingerprint']),
          capturedAt: toIso(r['captured_at']),
        })),
      };
    } catch (err) {
      if (isMissingTableError(err)) {
        return {
          projectId: scope.projectId,
          manifests: [],
          storageStatus: 'not_enabled_live' as const,
        };
      }
      throw err;
    }
  });

  app.post('/v1/projects/:projectId/consistency/reconcile', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectIdParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = reconcileBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid reconciliation request.',
      );
    }

    await requireProjectAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'consistency:reconcile',
    );

    throw new AppError(
      503,
      'CONSISTENCY_STORAGE_UNAVAILABLE',
      'Automated server reconciliation execution requires operator workflow approval (CONS-019, CONS-036).',
    );
  });
}
