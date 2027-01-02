import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  buildConflictComparison,
  planBulkConflictResolution,
  type BulkConflictCandidate,
  type EvidenceSnapshot,
} from '@synclab/core';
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

export type ConflictDbExecutor = DbExecutor & TransactionConnector;

export interface ConflictRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: ConflictDbExecutor | null;
}

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const conflictParamsSchema = z
  .object({ projectId: z.string().uuid(), conflictId: z.string().uuid() })
  .strict();
const listQuerySchema = z
  .object({
    workspaceId: z.string().uuid(),
    status: z.enum(['all', 'open', 'resolved', 'dismissed']).default('all'),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict();

const resolveBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    status: z.enum(['resolved', 'dismissed']).default('resolved'),
    strategy: z.enum(['last_write_wins', 'manual', 'server_wins', 'reject']),
    expectedServerRevision: z.number().int().min(1).optional(),
    resolvedPayload: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function asObjectOrNull(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

async function runConflictTransaction<T>(
  db: ConflictDbExecutor,
  fn: Parameters<typeof withTransaction<T>>[2],
): Promise<T> {
  try {
    return await withTransaction(db, { isolation: 'read committed' }, fn);
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err && typeof err === 'object' && 'cause' in err && err.cause instanceof AppError) {
      throw err.cause;
    }
    throw err;
  }
}

function mapConflictRow(row: Record<string, unknown>) {
  return {
    id: String(row['id']),
    workspaceId: String(row['workspace_id']),
    projectId: String(row['project_id']),
    collectionId: String(row['collection_id']),
    collectionName: typeof row['collection_name'] === 'string' ? row['collection_name'] : null,
    collectionSlug: typeof row['collection_slug'] === 'string' ? row['collection_slug'] : null,
    recordId: String(row['record_id']),
    operationId: typeof row['operation_id'] === 'string' ? row['operation_id'] : null,
    deviceId: typeof row['device_id'] === 'string' ? row['device_id'] : null,
    deviceName: typeof row['device_name'] === 'string' ? row['device_name'] : null,
    conflictType: String(row['conflict_type']),
    baseRevision:
      row['base_revision'] === null || row['base_revision'] === undefined
        ? null
        : Number(row['base_revision']),
    serverRevision: Number(row['server_revision']),
    basePayload: asObjectOrNull(row['base_payload']),
    localPayload: asObjectOrNull(row['local_payload']),
    remotePayload: asObjectOrNull(row['remote_payload']),
    status: String(row['status']) as 'open' | 'resolved' | 'dismissed',
    resolutionStrategy:
      typeof row['resolution_strategy'] === 'string' ? row['resolution_strategy'] : null,
    resolvedBy: typeof row['resolved_by'] === 'string' ? row['resolved_by'] : null,
    createdAt: toIso(row['created_at']),
    resolvedAt: row['resolved_at'] ? toIso(row['resolved_at']) : null,
  };
}

/**
 * Authenticated Fastify endpoints for Phase 26 Conflict Inspection & Resolution
 * (`INS-010`, `INS-022`, `INS-027`).
 * - Strictly enforces workspace membership AND project ownership (`404` on mismatch).
 * - Never mutates records during comparison or preview.
 * - Uses optimistic concurrency (`expectedServerRevision`) and row-level locking (`FOR UPDATE`)
 *   during atomic resolution commits.
 * - Returns honest `503` / `not_enabled_live` when `postgresManager` is absent.
 */
export function registerConflictRoutes(
  app: FastifyInstance,
  deps: ConflictRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    action:
      | 'conflicts:read'
      | 'conflicts:inspect-evidence'
      | 'conflicts:bulk-preview'
      | 'conflicts:bulk-resolve',
  ) {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'CONFLICT_STORAGE_UNAVAILABLE',
        'Authoritative conflict storage is not configured.',
      );
    }
    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, workspaceId);
    if (!workspace) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const membership = await deps.governanceRepository.getMembership(token, workspace.id, actorId);
    if (!membership || membership.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspace.id,
      projectId,
    );
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    const decision = deps.authorization.evaluate({
      actorId,
      accessMode: 'authenticated',
      action,
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
      projectStatus: project.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for conflict operation.');
    }
    return { workspace, project };
  }

  app.get('/v1/projects/:projectId/conflicts', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const query = listQuerySchema.safeParse(request.query ?? {});
    if (!query.success) {
      throw new AppError(400, 'INVALID_QUERY', 'Invalid query parameters.');
    }

    const { workspace, project } = await requireAccess(
      token,
      query.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'conflicts:read',
    );

    const db = deps.postgresManager ?? null;
    if (!db) {
      return {
        projectId: project.id,
        storageStatus: 'not_enabled_live' as const,
        counts: { total: 0, open: 0, resolved: 0, dismissed: 0 },
        conflicts: [],
      };
    }

    const values: unknown[] = [workspace.id, project.id];
    const statusFilter =
      query.data.status === 'all' ? '' : `AND c.status = $${values.push(query.data.status)}::public.conflict_status`;
    values.push(query.data.limit);

    const [countsRes, listRes] = await Promise.all([
      db.query<{
        total: string;
        open: string;
        resolved: string;
        dismissed: string;
      }>(
        `SELECT COUNT(*)::text AS total,
                COUNT(*) FILTER (WHERE status = 'open')::text AS open,
                COUNT(*) FILTER (WHERE status = 'resolved')::text AS resolved,
                COUNT(*) FILTER (WHERE status = 'dismissed')::text AS dismissed
         FROM public.sync_conflicts
         WHERE workspace_id = $1 AND project_id = $2`,
        [workspace.id, project.id],
      ),
      db.query<Record<string, unknown>>(
        `SELECT c.*,
                col.name AS collection_name,
                col.slug AS collection_slug,
                d.name AS device_name
         FROM public.sync_conflicts c
         LEFT JOIN public.collections col
           ON col.workspace_id = c.workspace_id
          AND col.project_id = c.project_id
          AND col.id = c.collection_id
         LEFT JOIN public.devices d
           ON d.workspace_id = c.workspace_id
          AND d.project_id = c.project_id
          AND d.id = c.device_id
         WHERE c.workspace_id = $1 AND c.project_id = $2 ${statusFilter}
         ORDER BY c.created_at DESC, c.id DESC
         LIMIT $${values.length}`,
        values,
      ),
    ]);

    const c = countsRes.rows[0];
    return {
      projectId: project.id,
      storageStatus: 'live' as const,
      counts: {
        total: Number(c?.total ?? '0'),
        open: Number(c?.open ?? '0'),
        resolved: Number(c?.resolved ?? '0'),
        dismissed: Number(c?.dismissed ?? '0'),
      },
      conflicts: listRes.rows.map(mapConflictRow),
    };
  });

  app.post('/v1/projects/:projectId/conflicts/:conflictId/resolve', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = conflictParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid identifiers.');
    const body = resolveBodySchema.safeParse(request.body ?? {});
    if (!body.success) throw new AppError(400, 'INVALID_REQUEST', 'Invalid resolution payload.');

    const { workspace, project } = await requireAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'conflicts:bulk-resolve',
    );

    const db = deps.postgresManager ?? null;
    if (!db) {
      throw new AppError(
        503,
        'CONFLICT_STORAGE_UNAVAILABLE',
        'Authoritative PostgreSQL conflict resolution is not enabled in this runtime.',
      );
    }

    return runConflictTransaction(db, async (tx) => {
      const locked = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.sync_conflicts
         WHERE workspace_id = $1 AND project_id = $2 AND id = $3
         FOR UPDATE`,
        [workspace.id, project.id, params.data.conflictId],
      );
      const row = locked.rows[0];
      if (!row) throw new AppError(404, 'CONFLICT_NOT_FOUND', 'Conflict not found.');

      if (String(row['status']) !== 'open') {
        throw new AppError(
          409,
          'CONFLICT_ALREADY_RESOLVED',
          'This conflict has already been resolved or dismissed.',
        );
      }

      const currentServerRev = Number(row['server_revision']);
      if (
        body.data.expectedServerRevision !== undefined &&
        body.data.expectedServerRevision !== currentServerRev
      ) {
        throw new AppError(
          409,
          'STALE_CONFLICT',
          'Underlying record revision changed. Refresh conflict details before applying resolution.',
        );
      }

      let appliedRevision: number | null = null;
      let changeLogSequence: string | null = null;

      if (
        body.data.status === 'resolved' &&
        body.data.strategy !== 'reject' &&
        body.data.resolvedPayload
      ) {
        const recRes = await tx.query<{ revision: string; schema_version: number }>(
          `UPDATE public.records
           SET payload = $5::jsonb,
               revision = revision + 1,
               updated_at = now()
           WHERE workspace_id = $1
             AND project_id = $2
             AND collection_id = $3
             AND id = $4
           RETURNING revision::text AS revision, schema_version`,
          [
            workspace.id,
            project.id,
            String(row['collection_id']),
            String(row['record_id']),
            JSON.stringify(body.data.resolvedPayload),
          ],
        );
        const rec = recRes.rows[0];
        if (!rec) {
          throw new AppError(404, 'RECORD_NOT_FOUND', 'Underlying record not found.');
        }
        appliedRevision = Number(rec.revision);

        const seqRes = await tx.query<{ seq: string }>(
          `SELECT private.next_project_change_sequence($1, $2)::text AS seq`,
          [workspace.id, project.id],
        );
        const seq = seqRes.rows[0]?.seq;
        if (seq) {
          changeLogSequence = seq;
          await tx.query(
            `INSERT INTO public.change_log (
               workspace_id, project_id, sequence, collection_id, record_id,
               operation_id, change_type, record_revision, payload, schema_version
             ) VALUES ($1,$2,$3::bigint,$4,$5,$6,'update',$7::bigint,$8::jsonb,$9)`,
            [
              workspace.id,
              project.id,
              seq,
              String(row['collection_id']),
              String(row['record_id']),
              row['operation_id'] ?? null,
              appliedRevision,
              JSON.stringify(body.data.resolvedPayload),
              rec.schema_version,
            ],
          );
        }
      }

      if (row['operation_id']) {
        const nextOpStatus =
          body.data.status === 'resolved' && body.data.strategy !== 'reject'
            ? 'applied'
            : 'rejected';
        await tx.query(
          `UPDATE public.sync_operations
           SET status = $4::public.operation_status,
               result_revision = COALESCE($5::bigint, result_revision),
               processed_at = now()
           WHERE workspace_id = $1
             AND project_id = $2
             AND operation_id = $3::uuid`,
          [
            workspace.id,
            project.id,
            String(row['operation_id']),
            nextOpStatus,
            appliedRevision,
          ],
        );
      }

      const updated = await tx.query<Record<string, unknown>>(
        `UPDATE public.sync_conflicts
         SET status = $4::public.conflict_status,
             resolution_strategy = $5::public.conflict_strategy,
             resolved_by = $6,
             resolved_at = now()
         WHERE workspace_id = $1 AND project_id = $2 AND id = $3
         RETURNING *`,
        [
          workspace.id,
          project.id,
          params.data.conflictId,
          body.data.status,
          body.data.strategy,
          auth.userId,
        ],
      );
      const updatedRow = updated.rows[0];
      if (!updatedRow) {
        throw new AppError(500, 'CONFLICT_UPDATE_FAILED', 'Failed to update conflict status.');
      }

      return {
        conflict: mapConflictRow(updatedRow),
        appliedRevision,
        changeLogSequence,
      };
    });
  });

  app.post('/v1/projects/:projectId/conflicts/compare', guard, async (request) => {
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
    await requireAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'conflicts:inspect-evidence',
    );

    const conflictId = typeof body?.['conflictId'] === 'string' ? body['conflictId'] : 'unknown';
    const base = body?.['base'] as EvidenceSnapshot | undefined;
    const local = body?.['local'] as EvidenceSnapshot | undefined;
    const remote = body?.['remote'] as EvidenceSnapshot | undefined;
    if (!base || !local || !remote) {
      throw new AppError(400, 'INVALID_REQUEST', 'base, local, and remote snapshots required.');
    }
    return buildConflictComparison({
      conflictId,
      evidenceVersion: 'ev-v1',
      base,
      local,
      remote,
      currentAuthoritativeRevision:
        typeof body?.['currentAuthoritativeRevision'] === 'string'
          ? body['currentAuthoritativeRevision']
          : null,
      causalRelationship: 'concurrent',
    });
  });

  app.post('/v1/projects/:projectId/conflicts/bulk/preview', guard, async (request) => {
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
    await requireAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'conflicts:bulk-preview',
    );

    const candidates = body?.['candidates'];
    if (!Array.isArray(candidates) || candidates.length > 200) {
      throw new AppError(400, 'INVALID_REQUEST', 'candidates array (<= 200 items) required.');
    }
    return planBulkConflictResolution(candidates as readonly BulkConflictCandidate[]);
  });

  app.post('/v1/projects/:projectId/conflicts/bulk/execute', guard, async (request) => {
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
    await requireAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'conflicts:bulk-resolve',
    );
    throw new AppError(
      503,
      'CONFLICT_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 26 bulk conflict execution is not enabled live in this runtime.',
    );
  });
}
