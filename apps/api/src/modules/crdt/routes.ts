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

export type CrdtQueryExecutor = Pick<PostgresClientManager, 'query'>;

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const crdtQuerySchema = z
  .object({
    workspaceId: z.string().uuid(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export interface CrdtStateObservation {
  readonly recordId: string;
  readonly crdtType: 'g-counter' | 'pn-counter' | 'g-set' | 'or-set' | 'lww-register' | 'crdt-map';
  readonly crdtVersion: number;
  readonly stateFormatVersion: number;
  readonly recordIncarnation: string;
  readonly internalState: unknown;
  readonly projectedValue: unknown;
  readonly authoritativeRevision: string;
  readonly updatedAt: string;
}

export interface CrdtReplicaMetadataObservation {
  readonly replicaId: string;
  readonly replicaIncarnation: string;
  readonly deviceId: string;
  readonly status: 'active' | 'retired';
  readonly createdAt: string;
}

export interface CrdtCommandReceiptObservation {
  readonly commandId: string;
  readonly recordId: string;
  readonly replicaId: string;
  readonly eventId: string;
  readonly appliedAt: string;
}

export interface CrdtRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: CrdtQueryExecutor | null;
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function isUndefinedSchemaError(err: unknown): boolean {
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
 * Authenticated, read-only Fastify endpoint for CRDT Studio project inspection
 * (`CRDT-010`, `CRDT-029`, `CRDT-032`).
 * - Strictly tenant-isolated: verifies active workspace membership AND project ownership (`404` on mismatch).
 * - Preserves full `internal_state` alongside `projected_value` (never drops actor/dot metadata).
 * - Never exposes mutation endpoints that bypass the shared mutation/sync pipeline.
 * - Falls back honestly to `storageStatus: 'not_enabled_live'` when PG is unconfigured or tables are absent.
 */
export function registerCrdtRoutes(app: FastifyInstance, deps: CrdtRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  app.get('/v1/projects/:projectId/crdt', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const queryParsed = crdtQuerySchema.safeParse(request.query ?? {});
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
        'CRDT_STORAGE_UNAVAILABLE',
        'Authoritative CRDT storage is not configured.',
      );
    }

    const { workspaceId, limit } = queryParsed.data;
    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, workspaceId);
    if (!workspace) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');

    const membership = await deps.governanceRepository.getMembership(
      token,
      workspace.id,
      auth.userId,
    );
    if (!membership || membership.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }

    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspace.id,
      params.data.projectId,
    );
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'crdt:inspect-state',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
    });

    const db = deps.postgresManager ?? null;
    if (!db) {
      return {
        workspaceId: workspace.id,
        projectId: project.id,
        states: [] as CrdtStateObservation[],
        replicas: [] as CrdtReplicaMetadataObservation[],
        receipts: [] as CrdtCommandReceiptObservation[],
        storageStatus: 'not_enabled_live' as const,
      };
    }

    try {
      const [statesRes, replicasRes, receiptsRes] = await Promise.all([
        db.query<{
          record_id: string;
          crdt_type: CrdtStateObservation['crdtType'];
          crdt_version: number;
          state_format_version: number;
          record_incarnation: string;
          internal_state: unknown;
          projected_value: unknown;
          authoritative_revision: string | number;
          updated_at: Date | string;
        }>(
          `SELECT
             record_id,
             crdt_type,
             crdt_version,
             state_format_version,
             record_incarnation,
             internal_state,
             projected_value,
             authoritative_revision::text AS authoritative_revision,
             updated_at
           FROM public.crdt_states
           WHERE workspace_id = $1
             AND project_id = $2
           ORDER BY updated_at DESC
           LIMIT $3`,
          [workspace.id, project.id, limit],
        ),
        db.query<{
          replica_id: string;
          replica_incarnation: string;
          device_id: string;
          status: 'active' | 'retired';
          created_at: Date | string;
        }>(
          `SELECT replica_id, replica_incarnation, device_id, status, created_at
             FROM public.crdt_replica_metadata
             WHERE workspace_id = $1
               AND project_id = $2
             ORDER BY created_at ASC
             LIMIT 100`,
          [workspace.id, project.id],
        ),
        db.query<{
          command_id: string;
          record_id: string;
          replica_id: string;
          event_id: string;
          applied_at: Date | string;
        }>(
          `SELECT command_id, record_id, replica_id, event_id, applied_at
             FROM public.crdt_command_receipts
             WHERE workspace_id = $1
               AND project_id = $2
             ORDER BY applied_at DESC
             LIMIT $3`,
          [workspace.id, project.id, limit],
        ),
      ]);

      return {
        workspaceId: workspace.id,
        projectId: project.id,
        states: statesRes.rows.map((s) => ({
          recordId: String(s.record_id),
          crdtType: s.crdt_type,
          crdtVersion: Number(s.crdt_version ?? 1),
          stateFormatVersion: Number(s.state_format_version ?? 1),
          recordIncarnation: String(s.record_incarnation),
          internalState: s.internal_state,
          projectedValue: s.projected_value,
          authoritativeRevision: String(s.authoritative_revision),
          updatedAt: toIso(s.updated_at),
        })),
        replicas: replicasRes.rows.map((r) => ({
          replicaId: String(r.replica_id),
          replicaIncarnation: String(r.replica_incarnation),
          deviceId: String(r.device_id),
          status: r.status === 'retired' ? ('retired' as const) : ('active' as const),
          createdAt: toIso(r.created_at),
        })),
        receipts: receiptsRes.rows.map((c) => ({
          commandId: String(c.command_id),
          recordId: String(c.record_id),
          replicaId: String(c.replica_id),
          eventId: String(c.event_id),
          appliedAt: toIso(c.applied_at),
        })),
        storageStatus: 'live' as const,
      };
    } catch (err) {
      if (isUndefinedSchemaError(err)) {
        return {
          workspaceId: workspace.id,
          projectId: project.id,
          states: [] as CrdtStateObservation[],
          replicas: [] as CrdtReplicaMetadataObservation[],
          receipts: [] as CrdtCommandReceiptObservation[],
          storageStatus: 'not_enabled_live' as const,
        };
      }
      throw err;
    }
  });
}
