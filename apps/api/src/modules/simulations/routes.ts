import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getSimulationStudio } from '@synclab/core';
import type { PostgresClientManager } from '@synclab/postgres-adapter';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

export type SimulationQueryExecutor = Pick<PostgresClientManager, 'query'>;

export interface SimulationRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: SimulationQueryExecutor | null;
}

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const sessionParamsSchema = z
  .object({ projectId: z.string().uuid(), sessionId: z.string().uuid() })
  .strict();

const listQuerySchema = z
  .object({
    workspaceId: z.string().uuid(),
    studioId: z.string().min(2).max(64).optional(),
    includeArchived: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const checkpointPayloadSchema = z
  .object({
    sequenceNumber: z.number().int().min(1),
    simulationClockIso: z.string().datetime(),
    engineVersion: z.string().min(1).max(32),
    stateSchemaVersion: z.number().int().min(1),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    statePayload: z.record(z.string(), z.unknown()),
  })
  .strict();

const createSessionBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    studioId: z.string().min(2).max(64),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(400).nullable().optional(),
    scenarioId: z.string().trim().max(80).nullable().optional(),
    status: z.enum(['idle', 'running', 'paused', 'completed', 'failed']).default('paused'),
    engineVersion: z.string().min(1).max(32).default('1.0.0'),
    stateSchemaVersion: z.number().int().min(1).default(1),
    config: z.record(z.string(), z.unknown()).default({}),
    initialCheckpoint: checkpointPayloadSchema.optional(),
  })
  .strict();

const updateSessionBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    expectedRevision: z.number().int().min(1),
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(400).nullable().optional(),
    status: z.enum(['idle', 'running', 'paused', 'completed', 'failed', 'archived']).optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapSessionRow(row: Record<string, unknown>) {
  return {
    id: String(row['id']),
    workspaceId: String(row['workspace_id']),
    projectId: String(row['project_id']),
    studioId: String(row['studio_id']),
    name: String(row['name']),
    description: typeof row['description'] === 'string' ? row['description'] : null,
    scenarioId: typeof row['scenario_id'] === 'string' ? row['scenario_id'] : null,
    persistenceMode: String(row['persistence_mode']),
    status: String(row['status']),
    engineVersion: String(row['engine_version']),
    stateSchemaVersion: Number(row['state_schema_version'] ?? 1),
    revision: Number(row['revision'] ?? 1),
    config:
      row['config'] && typeof row['config'] === 'object' && !Array.isArray(row['config'])
        ? row['config']
        : {},
    latestCheckpointSeq: Number(row['latest_checkpoint_seq'] ?? 0),
    createdBy: String(row['created_by']),
    updatedBy: String(row['updated_by']),
    createdAt: toIso(row['created_at']),
    updatedAt: toIso(row['updated_at']),
    archivedAt: row['archived_at'] ? toIso(row['archived_at']) : null,
  };
}

/**
 * Centralized Simulation Persistence API routes.
 * Reuses existing `experiments:*` RBAC permissions, enforces `404` cross-tenant
 * concealment, optimistic concurrency (`409 REVISION_CONFLICT`), and honest `503`
 * when `DATABASE_URL` is absent.
 */
export function registerSimulationRoutes(
  app: FastifyInstance,
  deps: SimulationRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    action: 'experiments:read' | 'experiments:record',
  ) {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'SIMULATION_STORAGE_UNAVAILABLE',
        'Simulation persistence storage is not configured.',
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
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    const decision = deps.authorization.evaluate({
      actorId,
      accessMode: 'authenticated',
      action,
      resourceType: 'simulation',
      resourceId: project.id,
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for simulation action.');
    }
    return { workspace, project };
  }

  app.get('/v1/projects/:projectId/simulations', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const query = listQuerySchema.safeParse(request.query ?? {});
    if (!query.success) throw new AppError(400, 'INVALID_QUERY', 'Invalid query parameters.');

    const { project } = await requireAccess(
      token,
      query.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'experiments:read',
    );

    const db = deps.postgresManager ?? null;
    if (!db) {
      return {
        projectId: project.id,
        sessions: [],
        storageStatus: 'not_enabled_live' as const,
      };
    }

    const values: unknown[] = [query.data.workspaceId, project.id];
    const filters: string[] = [];
    if (query.data.studioId) {
      values.push(query.data.studioId);
      filters.push(`studio_id = $${values.length}`);
    }
    if (!query.data.includeArchived) {
      filters.push('archived_at IS NULL');
    }
    values.push(query.data.limit);
    const extraWhere = filters.length > 0 ? `AND ${filters.join(' AND ')}` : '';

    try {
      const result = await db.query<Record<string, unknown>>(
        `SELECT *
         FROM public.simulation_sessions
         WHERE workspace_id = $1 AND project_id = $2 ${extraWhere}
         ORDER BY updated_at DESC, id DESC
         LIMIT $${values.length}`,
        values,
      );
      return {
        projectId: project.id,
        sessions: result.rows.map(mapSessionRow),
        storageStatus: 'live' as const,
      };
    } catch {
      throw new AppError(
        503,
        'SIMULATION_STORAGE_UNAVAILABLE',
        'Unable to read saved simulations from PostgreSQL.',
      );
    }
  });

  app.post('/v1/projects/:projectId/simulations', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const parsed = createSessionBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) throw new AppError(400, 'INVALID_REQUEST', 'Invalid simulation payload.');

    if (!getSimulationStudio(parsed.data.studioId)) {
      throw new AppError(400, 'UNKNOWN_STUDIO', 'Unregistered simulation studio identifier.');
    }

    const { project } = await requireAccess(
      token,
      parsed.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'experiments:record',
    );

    const db = deps.postgresManager ?? null;
    if (!db) {
      throw new AppError(
        503,
        'SIMULATION_STORAGE_UNAVAILABLE',
        'Direct PostgreSQL simulation persistence is not configured on this API server.',
      );
    }

    try {
      const cp = parsed.data.initialCheckpoint;
      const inserted = await db.query<Record<string, unknown>>(
        `INSERT INTO public.simulation_sessions (
           workspace_id, project_id, studio_id, name, description, scenario_id,
           persistence_mode, status, engine_version, state_schema_version,
           config, latest_checkpoint_seq, created_by, updated_by
         ) VALUES ($1,$2,$3,$4,$5,$6,'cloud',$7,$8,$9,$10::jsonb,$11,$12,$12)
         RETURNING *`,
        [
          parsed.data.workspaceId,
          project.id,
          parsed.data.studioId,
          parsed.data.name,
          parsed.data.description ?? null,
          parsed.data.scenarioId ?? null,
          parsed.data.status,
          parsed.data.engineVersion,
          parsed.data.stateSchemaVersion,
          JSON.stringify(parsed.data.config),
          cp ? cp.sequenceNumber : 0,
          auth.userId,
        ],
      );
      const sessionRow = inserted.rows[0];
      if (!sessionRow) {
        throw new AppError(500, 'SIMULATION_CREATE_FAILED', 'Failed to create simulation session.');
      }
      const session = mapSessionRow(sessionRow);

      if (cp) {
        await db.query(
          `INSERT INTO public.simulation_checkpoints (
             workspace_id, project_id, session_id, sequence_number,
             simulation_clock_iso, engine_version, state_schema_version,
             checksum, state_payload, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
           ON CONFLICT (session_id, sequence_number) DO NOTHING`,
          [
            parsed.data.workspaceId,
            project.id,
            session.id,
            cp.sequenceNumber,
            cp.simulationClockIso,
            cp.engineVersion,
            cp.stateSchemaVersion,
            cp.checksum,
            JSON.stringify(cp.statePayload),
            auth.userId,
          ],
        );
      }

      return reply.status(201).send({ session });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        503,
        'SIMULATION_STORAGE_UNAVAILABLE',
        'Unable to persist simulation session to PostgreSQL.',
      );
    }
  });

  app.get('/v1/projects/:projectId/simulations/:sessionId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = sessionParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid identifiers.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const { project } = await requireAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'experiments:read',
    );

    const db = deps.postgresManager ?? null;
    if (!db) {
      throw new AppError(
        503,
        'SIMULATION_STORAGE_UNAVAILABLE',
        'Direct PostgreSQL simulation persistence is not configured.',
      );
    }

    const sessionRes = await db.query<Record<string, unknown>>(
      `SELECT * FROM public.simulation_sessions
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3`,
      [workspaceId, project.id, params.data.sessionId],
    );
    const sessionRow = sessionRes.rows[0];
    if (!sessionRow) throw new AppError(404, 'SIMULATION_NOT_FOUND', 'Simulation not found.');

    const cpRes = await db.query<Record<string, unknown>>(
      `SELECT id, session_id, sequence_number, simulation_clock_iso,
              engine_version, state_schema_version, checksum, state_payload, created_at
       FROM public.simulation_checkpoints
       WHERE workspace_id = $1 AND project_id = $2 AND session_id = $3
       ORDER BY sequence_number DESC
       LIMIT 1`,
      [workspaceId, project.id, params.data.sessionId],
    );
    const cpRow = cpRes.rows[0];

    return {
      session: mapSessionRow(sessionRow),
      latestCheckpoint: cpRow
        ? {
            id: String(cpRow['id']),
            sessionId: String(cpRow['session_id']),
            sequenceNumber: Number(cpRow['sequence_number']),
            simulationClockIso: toIso(cpRow['simulation_clock_iso']),
            engineVersion: String(cpRow['engine_version']),
            stateSchemaVersion: Number(cpRow['state_schema_version']),
            checksum: String(cpRow['checksum']),
            statePayload: cpRow['state_payload'],
            createdAt: toIso(cpRow['created_at']),
          }
        : null,
    };
  });

  app.patch('/v1/projects/:projectId/simulations/:sessionId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = sessionParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid identifiers.');

    const parsed = updateSessionBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) throw new AppError(400, 'INVALID_REQUEST', 'Invalid update payload.');

    const { project } = await requireAccess(
      token,
      parsed.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'experiments:record',
    );

    const db = deps.postgresManager ?? null;
    if (!db) {
      throw new AppError(
        503,
        'SIMULATION_STORAGE_UNAVAILABLE',
        'Direct PostgreSQL simulation persistence is not configured.',
      );
    }

    const updated = await db.query<Record<string, unknown>>(
      `UPDATE public.simulation_sessions
       SET name = COALESCE($4, name),
           description = CASE WHEN $5::boolean THEN $6 ELSE description END,
           status = COALESCE($7::public.simulation_session_status, status),
           config = COALESCE($8::jsonb, config),
           archived_at = CASE WHEN $7 = 'archived' THEN now() ELSE archived_at END,
           revision = revision + 1,
           updated_by = $9,
           updated_at = now()
       WHERE workspace_id = $1
         AND project_id = $2
         AND id = $3
         AND revision = $10
       RETURNING *`,
      [
        parsed.data.workspaceId,
        project.id,
        params.data.sessionId,
        parsed.data.name ?? null,
        parsed.data.description !== undefined,
        parsed.data.description ?? null,
        parsed.data.status ?? null,
        parsed.data.config !== undefined ? JSON.stringify(parsed.data.config) : null,
        auth.userId,
        parsed.data.expectedRevision,
      ],
    );

    const row = updated.rows[0];
    if (!row) {
      const exists = await db.query<{ id: string }>(
        `SELECT id FROM public.simulation_sessions
         WHERE workspace_id = $1 AND project_id = $2 AND id = $3`,
        [parsed.data.workspaceId, project.id, params.data.sessionId],
      );
      if (!exists.rows[0]) {
        throw new AppError(404, 'SIMULATION_NOT_FOUND', 'Simulation not found.');
      }
      throw new AppError(
        409,
        'REVISION_CONFLICT',
        'Simulation was modified in another tab or device. Reload latest revision before saving.',
      );
    }

    return { session: mapSessionRow(row) };
  });

  app.post(
    '/v1/projects/:projectId/simulations/:sessionId/checkpoints',
    guard,
    async (request, reply) => {
      const auth = getAuthContext(request);
      const token = getVerifiedBearerToken(request);
      if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

      const params = sessionParamsSchema.safeParse(request.params);
      if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid identifiers.');

      const bodySchema = z
        .object({
          workspaceId: z.string().uuid(),
          checkpoint: checkpointPayloadSchema,
        })
        .strict();
      const parsed = bodySchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'INVALID_REQUEST', 'Invalid checkpoint payload.');
      }

      const { project } = await requireAccess(
        token,
        parsed.data.workspaceId,
        params.data.projectId,
        auth.userId,
        'experiments:record',
      );

      const db = deps.postgresManager ?? null;
      if (!db) {
        throw new AppError(
          503,
          'SIMULATION_STORAGE_UNAVAILABLE',
          'Direct PostgreSQL simulation persistence is not configured.',
        );
      }

      const cp = parsed.data.checkpoint;
      const inserted = await db.query<Record<string, unknown>>(
        `INSERT INTO public.simulation_checkpoints (
           workspace_id, project_id, session_id, sequence_number,
           simulation_clock_iso, engine_version, state_schema_version,
           checksum, state_payload, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
         ON CONFLICT (session_id, sequence_number) DO NOTHING
         RETURNING id, sequence_number, checksum, created_at`,
        [
          parsed.data.workspaceId,
          project.id,
          params.data.sessionId,
          cp.sequenceNumber,
          cp.simulationClockIso,
          cp.engineVersion,
          cp.stateSchemaVersion,
          cp.checksum,
          JSON.stringify(cp.statePayload),
          auth.userId,
        ],
      );

      await db.query(
        `UPDATE public.simulation_sessions
         SET latest_checkpoint_seq = GREATEST(latest_checkpoint_seq, $4),
             updated_by = $5,
             updated_at = now()
         WHERE workspace_id = $1 AND project_id = $2 AND id = $3`,
        [
          parsed.data.workspaceId,
          project.id,
          params.data.sessionId,
          cp.sequenceNumber,
          auth.userId,
        ],
      );

      return reply.status(inserted.rows[0] ? 201 : 200).send({
        deduplicated: !inserted.rows[0],
        sequenceNumber: cp.sequenceNumber,
        checksum: cp.checksum,
      });
    },
  );

  app.delete('/v1/projects/:projectId/simulations/:sessionId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = sessionParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid identifiers.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const { project } = await requireAccess(
      token,
      workspaceId,
      params.data.projectId,
      auth.userId,
      'experiments:record',
    );

    const db = deps.postgresManager ?? null;
    if (!db) {
      throw new AppError(
        503,
        'SIMULATION_STORAGE_UNAVAILABLE',
        'Direct PostgreSQL simulation persistence is not configured.',
      );
    }

    const deleted = await db.query<{ id: string }>(
      `DELETE FROM public.simulation_sessions
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3
       RETURNING id`,
      [workspaceId, project.id, params.data.sessionId],
    );
    if (!deleted.rows[0]) throw new AppError(404, 'SIMULATION_NOT_FOUND', 'Simulation not found.');

    return { deleted: true, id: deleted.rows[0].id };
  });
}
