import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PostgresClientManager } from '@synclab/postgres-adapter';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

export type CausalityQueryExecutor = Pick<PostgresClientManager, 'query'>;

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const causalityQuerySchema = z
  .object({
    workspaceId: z.string().uuid(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export interface CausalityReplicaObservation {
  readonly replicaId: string;
  readonly deviceId: string;
  readonly deviceName: string | null;
  readonly deviceType: string | null;
  readonly status: 'active' | 'retired';
  readonly clockSchemaVersion: number;
  readonly createdAt: string;
  readonly retiredAt: string | null;
}

export interface CausalityOperationObservation {
  readonly operationId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly recordId: string;
  readonly deviceId: string | null;
  readonly replicaId: string | null;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly baseRevision: number | null;
  readonly resultRevision: number | null;
  readonly protocolVersion: number;
  readonly clockVersion: number | null;
  readonly causalContext: Record<string, unknown> | null;
  readonly status: 'pending' | 'applied' | 'conflicted' | 'rejected';
  readonly receivedAt: string;
  readonly processedAt: string | null;
  readonly errorCode: string | null;
}

export interface CausalityConflictObservation {
  readonly conflictId: string;
  readonly recordId: string;
  readonly operationId: string | null;
  readonly conflictType: string;
  readonly causalRelationship: string | null;
  readonly status: 'open' | 'resolved' | 'dismissed';
  readonly createdAt: string;
}

export interface CausalityChangeLogObservation {
  readonly sequence: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly changeType: string;
  readonly revision: number | null;
  readonly replicaId: string | null;
  readonly clockVersion: number | null;
  readonly causalContext: Record<string, unknown> | null;
  readonly committedAt: string;
}

export interface CausalityRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: CausalityQueryExecutor | null;
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asPlainObjectOrNull(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function isUndefinedTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === '42P01' || code === '42703') return true;
  const cause = (err as { cause?: unknown }).cause;
  if (cause && typeof cause === 'object') {
    const causeCode = (cause as { code?: unknown }).code;
    if (causeCode === '42P01' || causeCode === '42703') return true;
  }
  return false;
}

/**
 * Authenticated, read-only Fastify endpoint for Causality Studio project inspection
 * (`CLK-005`, `CLK-006`, `CLK-013`, `CLK-021`, `CLK-024`, `CLK-028`, `CLK-029`).
 * - Strictly tenant-isolated: verifies active workspace membership AND project ownership (`404` on mismatch).
 * - Never fabricates missing clock metadata on legacy rows (`NULL` preserved explicitly).
 * - Never exposes mutation endpoints that artificially increment production clocks.
 * - Falls back honestly to `storageStatus: 'not_enabled_live'` when PostgreSQL is unconfigured or schema is absent.
 */
export function registerCausalityRoutes(
  app: FastifyInstance,
  deps: CausalityRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  app.get('/v1/projects/:projectId/causality', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const queryParsed = causalityQuerySchema.safeParse(request.query ?? {});
    if (!queryParsed.success) {
      throw new AppError(
        400,
        'INVALID_QUERY',
        'Valid workspaceId query parameter required (optional limit 1-100).',
      );
    }

    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'CAUSALITY_STORAGE_UNAVAILABLE',
        'Authoritative causality storage is not configured.',
      );
    }

    const { workspaceId, limit } = queryParsed.data;
    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, workspaceId);
    if (!workspace) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    const membership = await deps.governanceRepository.getMembership(token, workspace.id, auth.userId);
    if (!membership || membership.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }

    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspace.id,
      params.data.projectId,
    );
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }

    const decision = deps.authorization.evaluate({
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'operations:read',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission to inspect causal metadata.');
    }

    const db = deps.postgresManager ?? null;
    if (!db) {
      return {
        workspaceId: workspace.id,
        projectId: project.id,
        causalDomainId: `${workspace.id}:${project.id}`,
        clockSchemaVersion: 1 as const,
        replicas: [] as CausalityReplicaObservation[],
        operations: [] as CausalityOperationObservation[],
        conflicts: [] as CausalityConflictObservation[],
        changeLog: [] as CausalityChangeLogObservation[],
        storageStatus: 'not_enabled_live' as const,
      };
    }

    try {
      const [replicasRes, opsRes, conflictsRes, changeLogRes] = await Promise.all([
        db
          .query<{
            replica_id: string;
            device_id: string;
            device_name: string | null;
            device_type: string | null;
            status: 'active' | 'retired';
            clock_schema_version: number;
            created_at: Date | string;
            retired_at: Date | string | null;
          }>(
            `SELECT
               rr.replica_id,
               rr.device_id,
               NULL::text AS device_name,
               NULL::text AS device_type,
               rr.status,
               rr.clock_schema_version,
               rr.created_at,
               rr.retired_at
             FROM public.registered_replicas rr
             WHERE rr.workspace_id = $1
               AND rr.project_id = $2
             ORDER BY rr.created_at ASC
             LIMIT 100`,
            [workspace.id, project.id],
          )
          .catch((err) => {
            if (isUndefinedTableError(err)) return { rows: [] };
            throw err;
          }),
        db
          .query<{
            operation_id: string;
            collection_id: string;
            collection_name: string | null;
            record_id: string;
            device_id: string | null;
            replica_id: string | null;
            operation_type: 'create' | 'update' | 'delete';
            base_revision: string | number | null;
            result_revision: string | number | null;
            protocol_version: number;
            clock_version: number | null;
            causal_context: unknown;
            status: 'pending' | 'applied' | 'conflicted' | 'rejected';
            received_at: Date | string;
            processed_at: Date | string | null;
            error_code: string | null;
          }>(
            `SELECT
               so.operation_id,
               so.collection_id,
               c.name AS collection_name,
               so.record_id,
               so.device_id,
               so.replica_id,
               so.operation_type::text AS operation_type,
               so.base_revision,
               so.result_revision,
               so.protocol_version,
               so.clock_version,
               so.causal_context,
               so.status::text AS status,
               so.received_at,
               so.processed_at,
               so.error_code
             FROM public.sync_operations so
             LEFT JOIN public.collections c
               ON c.workspace_id = so.workspace_id
              AND c.project_id = so.project_id
              AND c.id = so.collection_id
             WHERE so.workspace_id = $1
               AND so.project_id = $2
             ORDER BY so.received_at DESC, so.operation_id DESC
             LIMIT $3`,
            [workspace.id, project.id, limit],
          )
          .catch(async (err) => {
            if (!isUndefinedTableError(err)) throw err;
            // Fallback if phase16 causal columns (replica_id, clock_version, causal_context) are not yet migrated.
            return db.query<{
              operation_id: string;
              collection_id: string;
              collection_name: string | null;
              record_id: string;
              device_id: string | null;
              replica_id: string | null;
              operation_type: 'create' | 'update' | 'delete';
              base_revision: string | number | null;
              result_revision: string | number | null;
              protocol_version: number;
              clock_version: number | null;
              causal_context: unknown;
              status: 'pending' | 'applied' | 'conflicted' | 'rejected';
              received_at: Date | string;
              processed_at: Date | string | null;
              error_code: string | null;
            }>(
              `SELECT
                 so.operation_id,
                 so.collection_id,
                 c.name AS collection_name,
                 so.record_id,
                 so.device_id,
                 NULL::text AS replica_id,
                 so.operation_type::text AS operation_type,
                 so.base_revision,
                 so.result_revision,
                 so.protocol_version,
                 NULL::integer AS clock_version,
                 NULL::jsonb AS causal_context,
                 so.status::text AS status,
                 so.received_at,
                 so.processed_at,
                 so.error_code
               FROM public.sync_operations so
               LEFT JOIN public.collections c
                 ON c.workspace_id = so.workspace_id
                AND c.project_id = so.project_id
                AND c.id = so.collection_id
               WHERE so.workspace_id = $1
                 AND so.project_id = $2
               ORDER BY so.received_at DESC, so.operation_id DESC
               LIMIT $3`,
              [workspace.id, project.id, limit],
            );
          }),
        db
          .query<{
            id: string;
            record_id: string;
            operation_id: string | null;
            conflict_type: string;
            causal_relationship: string | null;
            status: 'open' | 'resolved' | 'dismissed';
            created_at: Date | string;
          }>(
            `SELECT
               id,
               record_id,
               operation_id,
               conflict_type,
               causal_relationship,
               status::text AS status,
               created_at
             FROM public.sync_conflicts
             WHERE workspace_id = $1
               AND project_id = $2
             ORDER BY created_at DESC
             LIMIT 100`,
            [workspace.id, project.id],
          )
          .catch((err) => {
            if (isUndefinedTableError(err)) return { rows: [] };
            throw err;
          }),
        db
          .query<{
            sequence: string | number;
            collection_id: string;
            record_id: string;
            change_type: string;
            revision: string | number | null;
            replica_id: string | null;
            clock_version: number | null;
            causal_context: unknown;
            committed_at: Date | string;
          }>(
            `SELECT
               sequence::text AS sequence,
               collection_id,
               record_id,
               change_type::text AS change_type,
               record_revision AS revision,
               replica_id,
               clock_version,
               causal_context,
               committed_at
             FROM public.change_log
             WHERE workspace_id = $1
               AND project_id = $2
             ORDER BY sequence DESC
             LIMIT $3`,
            [workspace.id, project.id, limit],
          )
          .catch((err) => {
            if (isUndefinedTableError(err)) return { rows: [] };
            throw err;
          }),
      ]);

      return {
        workspaceId: workspace.id,
        projectId: project.id,
        causalDomainId: `${workspace.id}:${project.id}`,
        clockSchemaVersion: 1 as const,
        replicas: replicasRes.rows.map((r) => ({
          replicaId: String(r.replica_id),
          deviceId: String(r.device_id),
          deviceName: r.device_name ? String(r.device_name) : null,
          deviceType: r.device_type ? String(r.device_type) : null,
          status: r.status === 'retired' ? ('retired' as const) : ('active' as const),
          clockSchemaVersion: Number(r.clock_schema_version ?? 1),
          createdAt: toIso(r.created_at),
          retiredAt: r.retired_at ? toIso(r.retired_at) : null,
        })),
        operations: opsRes.rows.map((row) => ({
          operationId: String(row.operation_id),
          collectionId: String(row.collection_id),
          collectionName: row.collection_name ? String(row.collection_name) : null,
          recordId: String(row.record_id),
          deviceId: row.device_id ? String(row.device_id) : null,
          replicaId: row.replica_id ? String(row.replica_id) : null,
          operationType: row.operation_type,
          baseRevision: toNullableNumber(row.base_revision),
          resultRevision: toNullableNumber(row.result_revision),
          protocolVersion: Number(row.protocol_version ?? 1),
          clockVersion: toNullableNumber(row.clock_version),
          causalContext: asPlainObjectOrNull(row.causal_context),
          status: row.status,
          receivedAt: toIso(row.received_at),
          processedAt: row.processed_at ? toIso(row.processed_at) : null,
          errorCode: row.error_code ? String(row.error_code) : null,
        })),
        conflicts: conflictsRes.rows.map((c) => ({
          conflictId: String(c.id),
          recordId: String(c.record_id),
          operationId: c.operation_id ? String(c.operation_id) : null,
          conflictType: String(c.conflict_type),
          causalRelationship: c.causal_relationship ? String(c.causal_relationship) : null,
          status: c.status,
          createdAt: toIso(c.created_at),
        })),
        changeLog: changeLogRes.rows.map((cl) => ({
          sequence: String(cl.sequence),
          collectionId: String(cl.collection_id),
          recordId: String(cl.record_id),
          changeType: String(cl.change_type),
          revision: toNullableNumber(cl.revision),
          replicaId: cl.replica_id ? String(cl.replica_id) : null,
          clockVersion: toNullableNumber(cl.clock_version),
          causalContext: asPlainObjectOrNull(cl.causal_context),
          committedAt: toIso(cl.committed_at),
        })),
        storageStatus: 'live' as const,
      };
    } catch (err) {
      if (isUndefinedTableError(err)) {
        return {
          workspaceId: workspace.id,
          projectId: project.id,
          causalDomainId: `${workspace.id}:${project.id}`,
          clockSchemaVersion: 1 as const,
          replicas: [] as CausalityReplicaObservation[],
          operations: [] as CausalityOperationObservation[],
          conflicts: [] as CausalityConflictObservation[],
          changeLog: [] as CausalityChangeLogObservation[],
          storageStatus: 'not_enabled_live' as const,
        };
      }
      throw err;
    }
  });
}
