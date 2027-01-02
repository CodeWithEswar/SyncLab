import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  planDeadLetterRecovery,
  redactDiagnosticHeaders,
  redactDiagnosticPayload,
  type OperationTraceEvent,
} from '@synclab/core';
import type { PostgresClientManager } from '@synclab/postgres-adapter';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const operationParamsSchema = z
  .object({ projectId: z.string().uuid(), operationId: z.string().uuid() })
  .strict();
const detailQuerySchema = z.object({ workspaceId: z.string().uuid() }).strict();
const listOperationsQuerySchema = z
  .object({
    workspaceId: z.string().uuid(),
    status: z.enum(['pending', 'applied', 'conflicted', 'rejected']).optional(),
    search: z.string().trim().min(1).max(80).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export type OperationQueryExecutor = Pick<PostgresClientManager, 'query'>;

export interface OperationCounts {
  readonly total: number;
  readonly pending: number;
  readonly applied: number;
  readonly conflicted: number;
  readonly rejected: number;
}

export interface ProjectOperationSummary {
  readonly operationId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly collectionSlug: string | null;
  readonly recordId: string;
  readonly deviceId: string | null;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly baseRevision: number | null;
  readonly resultRevision: number | null;
  readonly protocolVersion: number;
  readonly status: 'pending' | 'applied' | 'conflicted' | 'rejected';
  readonly payloadHash: string;
  readonly receivedAt: string;
  readonly processedAt: string | null;
  readonly errorCode: string | null;
}

const EMPTY_COUNTS: OperationCounts = {
  total: 0,
  pending: 0,
  applied: 0,
  conflicted: 0,
  rejected: 0,
};

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export interface OperationRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: OperationQueryExecutor | null;
}

/**
 * Authenticated Fastify endpoints for Phase 27 Operation Inspection & Dead-Letter Recovery Planning
 * (`OPS-013`, `OPS-017`, `OPS-018`, `OPS-019`). Never enables unrestricted HTTP replay.
 */
export function registerOperationRoutes(
  app: FastifyInstance,
  deps: OperationRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    actorId: string,
    action:
      | 'operations:read'
      | 'operations:inspect-requests'
      | 'operations:preview-recovery'
      | 'operations:execute-recovery',
  ): Promise<void> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'OPERATION_STORAGE_UNAVAILABLE',
        'Authoritative operation storage is not configured.',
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
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for operation action.');
    }
  }

  app.get('/v1/projects/:projectId/operations', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const queryParsed = listOperationsQuerySchema.safeParse(request.query ?? {});
    if (!queryParsed.success) {
      throw new AppError(
        400,
        'INVALID_QUERY',
        'Valid workspaceId query parameter required (optional status, limit 1-100).',
      );
    }

    const { workspaceId, status, search, limit } = queryParsed.data;
    await requireAccess(token, workspaceId, auth.userId, 'operations:read');

    const db = deps.postgresManager ?? null;
    if (!db || !deps.governanceRepository) {
      return {
        projectId: params.data.projectId,
        operations: [] as ProjectOperationSummary[],
        counts: EMPTY_COUNTS,
        storageStatus: 'not_enabled_live' as const,
      };
    }

    // Verify project belongs to this authorized workspace before querying DB rows.
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspaceId,
      params.data.projectId,
    );
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }

    try {
      const countsResult = await db.query<{ status: string; count: number }>(
        `SELECT status::text AS status, COUNT(*)::int AS count
         FROM public.sync_operations
         WHERE workspace_id = $1 AND project_id = $2
         GROUP BY status`,
        [workspaceId, project.id],
      );

      let pending = 0;
      let applied = 0;
      let conflicted = 0;
      let rejected = 0;
      for (const row of countsResult.rows) {
        const count = Number(row.count ?? 0);
        if (row.status === 'pending') pending = count;
        else if (row.status === 'applied') applied = count;
        else if (row.status === 'conflicted') conflicted = count;
        else if (row.status === 'rejected') rejected = count;
      }
      const counts: OperationCounts = {
        total: pending + applied + conflicted + rejected,
        pending,
        applied,
        conflicted,
        rejected,
      };

      const whereValues: unknown[] = [workspaceId, project.id];
      const statusClause = status
        ? (() => {
            whereValues.push(status);
            return `AND so.status = $${whereValues.length}::public.operation_status`;
          })()
        : '';
      const searchClause = search
        ? (() => {
            const escaped = `%${search.replace(/[%_\\]/g, '\\$&')}%`;
            whereValues.push(escaped);
            const idx = whereValues.length;
            return `AND (so.operation_id::text ILIKE $${idx} OR so.record_id::text ILIKE $${idx} OR COALESCE(c.name, '') ILIKE $${idx} OR COALESCE(so.error_code, '') ILIKE $${idx})`;
          })()
        : '';
      whereValues.push(limit);
      const limitPlaceholder = `$${whereValues.length}`;

      const rowsResult = await db.query<{
        operation_id: string;
        collection_id: string;
        collection_name: string | null;
        collection_slug: string | null;
        record_id: string;
        device_id: string | null;
        operation_type: 'create' | 'update' | 'delete';
        base_revision: string | number | null;
        result_revision: string | number | null;
        protocol_version: number;
        status: 'pending' | 'applied' | 'conflicted' | 'rejected';
        payload_hash: string;
        received_at: Date | string;
        processed_at: Date | string | null;
        error_code: string | null;
      }>(
        `SELECT
           so.operation_id,
           so.collection_id,
           c.name AS collection_name,
           c.slug AS collection_slug,
           so.record_id,
           so.device_id,
           so.operation_type::text AS operation_type,
           so.base_revision,
           so.result_revision,
           so.protocol_version,
           so.status::text AS status,
           so.payload_hash,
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
           ${statusClause}
           ${searchClause}
         ORDER BY so.received_at DESC, so.operation_id DESC
         LIMIT ${limitPlaceholder}`,
        whereValues,
      );

      const operations: ProjectOperationSummary[] = rowsResult.rows.map((row) => ({
        operationId: String(row.operation_id),
        collectionId: String(row.collection_id),
        collectionName: row.collection_name ? String(row.collection_name) : null,
        collectionSlug: row.collection_slug ? String(row.collection_slug) : null,
        recordId: String(row.record_id),
        deviceId: row.device_id ? String(row.device_id) : null,
        operationType: row.operation_type,
        baseRevision: toNullableNumber(row.base_revision),
        resultRevision: toNullableNumber(row.result_revision),
        protocolVersion: Number(row.protocol_version ?? 1),
        status: row.status,
        payloadHash: String(row.payload_hash),
        receivedAt: toIsoString(row.received_at),
        processedAt: row.processed_at ? toIsoString(row.processed_at) : null,
        errorCode: row.error_code ? String(row.error_code) : null,
      }));

      return {
        projectId: project.id,
        operations,
        counts,
        storageStatus: 'live' as const,
      };
    } catch {
      throw new AppError(
        503,
        'OPERATION_STORAGE_UNAVAILABLE',
        'Unable to read authoritative project operations from PostgreSQL.',
      );
    }
  });

  app.get('/v1/projects/:projectId/operations/:operationId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = operationParamsSchema.safeParse(request.params);
    if (!params.success) {
      throw new AppError(400, 'INVALID_PARAMS', 'Valid projectId and operationId UUIDs required.');
    }

    const queryParsed = detailQuerySchema.safeParse(request.query ?? {});
    if (!queryParsed.success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const { workspaceId } = queryParsed.data;
    await requireAccess(token, workspaceId, auth.userId, 'operations:read');

    const db = deps.postgresManager ?? null;
    if (!db || !deps.governanceRepository) {
      throw new AppError(
        503,
        'OPERATION_STORAGE_UNAVAILABLE',
        'Authoritative PostgreSQL operation inspection is not enabled live in this runtime.',
      );
    }

    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspaceId,
      params.data.projectId,
    );
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

    const opResult = await db.query<{
      operation_id: string;
      collection_id: string;
      collection_name: string | null;
      collection_slug: string | null;
      record_id: string;
      device_id: string | null;
      operation_type: 'create' | 'update' | 'delete';
      base_revision: string | number | null;
      result_revision: string | number | null;
      protocol_version: number;
      status: 'pending' | 'applied' | 'conflicted' | 'rejected';
      payload: unknown;
      payload_hash: string;
      received_at: Date | string;
      processed_at: Date | string | null;
      error_code: string | null;
      receipt_id: string | null;
      receipt_outcome: string | null;
      receipt_fingerprint: string | null;
      receipt_resulting_revision: string | number | null;
      receipt_change_log_sequence: string | number | null;
      receipt_conflict_id: string | null;
      receipt_error_code: string | null;
      receipt_committed_at: Date | string | null;
      receipt_expires_at: Date | string | null;
    }>(
      `SELECT
         so.operation_id,
         so.collection_id,
         c.name AS collection_name,
         c.slug AS collection_slug,
         so.record_id,
         so.device_id,
         so.operation_type::text AS operation_type,
         so.base_revision,
         so.result_revision,
         so.protocol_version,
         so.status::text AS status,
         so.payload,
         so.payload_hash,
         so.received_at,
         so.processed_at,
         so.error_code,
         r.id AS receipt_id,
         r.outcome::text AS receipt_outcome,
         r.operation_fingerprint AS receipt_fingerprint,
         r.resulting_revision AS receipt_resulting_revision,
         r.change_log_sequence AS receipt_change_log_sequence,
         r.conflict_id AS receipt_conflict_id,
         r.error_code AS receipt_error_code,
         r.committed_at AS receipt_committed_at,
         r.expires_at AS receipt_expires_at
       FROM public.sync_operations so
       LEFT JOIN public.collections c
         ON c.workspace_id = so.workspace_id
        AND c.project_id = so.project_id
        AND c.id = so.collection_id
       LEFT JOIN public.operation_receipts r
         ON r.workspace_id = so.workspace_id
        AND r.project_id = so.project_id
        AND r.operation_id = so.operation_id
       WHERE so.workspace_id = $1
         AND so.project_id = $2
         AND so.operation_id = $3
       LIMIT 1`,
      [workspaceId, project.id, params.data.operationId],
    );

    const row = opResult.rows[0];
    if (!row) {
      throw new AppError(404, 'OPERATION_NOT_FOUND', 'Operation not found.');
    }

    const receivedAt = toIsoString(row.received_at);
    const processedAt = row.processed_at ? toIsoString(row.processed_at) : null;
    const receiptCommittedAt = row.receipt_committed_at
      ? toIsoString(row.receipt_committed_at)
      : null;

    const traceEvents: OperationTraceEvent[] = [
      {
        eventId: `srv-recv-${row.operation_id}`,
        operationId: String(row.operation_id),
        attemptId: null,
        batchId: null,
        correlationId: null,
        category: 'transport',
        source: 'server',
        message: `Operation received (${row.operation_type})`,
        durability: 'durable',
        observedAt: receivedAt,
        durationMs: null,
      },
    ];
    if (receiptCommittedAt) {
      traceEvents.push({
        eventId: `db-receipt-${row.receipt_id ?? row.operation_id}`,
        operationId: String(row.operation_id),
        attemptId: null,
        batchId: null,
        correlationId: null,
        category: 'receipt',
        source: 'database',
        message: `Idempotency receipt recorded (${row.receipt_outcome ?? 'unknown'})`,
        durability: 'durable',
        observedAt: receiptCommittedAt,
        durationMs: null,
      });
    }
    if (processedAt) {
      traceEvents.push({
        eventId: `srv-proc-${row.operation_id}`,
        operationId: String(row.operation_id),
        attemptId: null,
        batchId: null,
        correlationId: null,
        category: row.status === 'conflicted' ? 'conflict' : 'reconciliation',
        source: 'server',
        message: `Server status finalized as ${row.status}`,
        durability: 'durable',
        observedAt: processedAt,
        durationMs: null,
      });
    }

    return {
      operation: {
        operationId: String(row.operation_id),
        collectionId: String(row.collection_id),
        collectionName: row.collection_name ? String(row.collection_name) : null,
        collectionSlug: row.collection_slug ? String(row.collection_slug) : null,
        recordId: String(row.record_id),
        deviceId: row.device_id ? String(row.device_id) : null,
        operationType: row.operation_type,
        baseRevision: toNullableNumber(row.base_revision),
        resultRevision: toNullableNumber(row.result_revision),
        protocolVersion: Number(row.protocol_version ?? 1),
        status: row.status,
        payloadHash: String(row.payload_hash),
        receivedAt,
        processedAt,
        errorCode: row.error_code ? String(row.error_code) : null,
      },
      sanitizedPayload: redactDiagnosticPayload(row.payload ?? {}),
      sanitizedHeaders: redactDiagnosticHeaders({
        'content-type': 'application/json',
        'x-sync-protocol': `sync/v${Number(row.protocol_version ?? 1)}`,
      }),
      receipt: row.receipt_id
        ? {
            receiptId: String(row.receipt_id),
            outcome: String(row.receipt_outcome ?? 'unknown'),
            fingerprint: String(row.receipt_fingerprint ?? ''),
            resultingRevision: toNullableNumber(row.receipt_resulting_revision),
            changeLogSequence: toNullableNumber(row.receipt_change_log_sequence),
            conflictId: row.receipt_conflict_id ? String(row.receipt_conflict_id) : null,
            errorCode: row.receipt_error_code ? String(row.receipt_error_code) : null,
            committedAt: receiptCommittedAt,
            expiresAt: row.receipt_expires_at ? toIsoString(row.receipt_expires_at) : null,
          }
        : null,
      traceEvents,
    };
  });

  app.post('/v1/projects/:projectId/operations/diagnostics/redact', guard, async (request) => {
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
    await requireAccess(token, workspaceId, auth.userId, 'operations:inspect-requests');

    const rawHeaders =
      body?.['headers'] && typeof body['headers'] === 'object' && !Array.isArray(body['headers'])
        ? (body['headers'] as Record<string, string | undefined>)
        : {};
    return {
      headers: redactDiagnosticHeaders(rawHeaders),
      payload: redactDiagnosticPayload(body?.['payload'] ?? null),
    };
  });

  app.post(
    '/v1/projects/:projectId/operations/:operationId/recovery-plan',
    guard,
    async (request) => {
      const auth = getAuthContext(request);
      const token = getVerifiedBearerToken(request);
      if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

      const body = request.body as Record<string, unknown> | null;
      const workspaceId = body?.['workspaceId'];
      if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
        throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
      }
      await requireAccess(token, workspaceId, auth.userId, 'operations:preview-recovery');

      const operationId = (request.params as { operationId: string }).operationId;
      const failureKind = body?.['failureKind'];
      if (
        failureKind !== 'unknown_outcome' &&
        failureKind !== 'transient_exhausted' &&
        failureKind !== 'conflict' &&
        failureKind !== 'invalid_payload' &&
        failureKind !== 'domain_constraint'
      ) {
        throw new AppError(400, 'INVALID_REQUEST', 'Valid failureKind required.');
      }
      return planDeadLetterRecovery({
        operationId,
        failureKind,
        authorized: true,
        hasReceiptLookup: Boolean(body?.['hasReceiptLookup']),
      });
    },
  );

  app.post('/v1/projects/:projectId/operations/:operationId/recover', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const body = request.body as Record<string, unknown> | null;
    const workspaceId = body?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }
    await requireAccess(token, workspaceId, auth.userId, 'operations:execute-recovery');
    throw new AppError(
      503,
      'OPERATION_STORAGE_UNAVAILABLE',
      'Authoritative PostgreSQL Phase 27 dead-letter execution is not enabled live in this runtime.',
    );
  });
}
