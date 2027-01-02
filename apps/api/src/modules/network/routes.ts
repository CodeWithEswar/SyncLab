import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NETWORK_PRESETS_V1 } from '@synclab/core';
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

export type NetworkDbExecutor = DbExecutor & TransactionConnector;

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const policyDeviceParamsSchema = z
  .object({ projectId: z.string().uuid(), deviceId: z.string().uuid() })
  .strict();

const directionalSchema = z
  .object({
    baseLatencyMs: z.number().finite().min(0).max(30_000),
    jitterMs: z.number().finite().min(0).max(10_000),
    lossProbability: z.number().finite().min(0).max(1),
    duplicateProbability: z.number().finite().min(0).max(1),
    maxAdditionalCopies: z.number().int().min(0).max(5),
    reorderProbability: z.number().finite().min(0).max(1),
    reorderWindowMs: z.number().finite().min(0).max(10_000),
    bandwidthKbps: z.number().finite().min(8).max(1_000_000).nullable(),
  })
  .strict();

const savePolicyBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    name: z.string().trim().min(1).max(80),
    enabled: z.boolean(),
    blackout: z.boolean(),
    seed: z.string().trim().min(1).max(128),
    outbound: directionalSchema,
    inbound: directionalSchema,
    timeoutMs: z.number().finite().min(1).max(60_000).nullable(),
    clockOffsetMs: z.number().finite().min(-86_400_000).max(86_400_000),
    expectedRevision: z.number().int().min(1).optional(),
  })
  .strict();

const createPolicyBodySchema = savePolicyBodySchema.extend({
  deviceId: z.string().uuid(),
});

const disableAllBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
  })
  .strict();

const eventsQuerySchema = z
  .object({
    workspaceId: z.string().uuid(),
    deviceId: z.string().uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export interface PersistedNetworkPolicyDto {
  readonly policyId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly version: 1;
  readonly revision: number;
  readonly name: string;
  readonly enabled: boolean;
  readonly blackout: boolean;
  readonly seed: string;
  readonly outbound: z.infer<typeof directionalSchema>;
  readonly inbound: z.infer<typeof directionalSchema>;
  readonly timeoutMs: number | null;
  readonly clockOffsetMs: number;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface NetworkRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: NetworkDbExecutor | null;
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === '42P01') return true;
  const cause = (err as { cause?: unknown }).cause;
  return Boolean(cause && typeof cause === 'object' && (cause as { code?: unknown }).code === '42P01');
}

function mapPolicyRow(row: Record<string, unknown>): PersistedNetworkPolicyDto | null {
  const rawConditions = row['conditions'];
  if (!rawConditions || typeof rawConditions !== 'object' || Array.isArray(rawConditions)) {
    return null;
  }
  const c = rawConditions as Record<string, unknown>;
  const outParsed = directionalSchema.safeParse(c['outbound']);
  const inParsed = directionalSchema.safeParse(c['inbound']);
  if (!outParsed.success || !inParsed.success) {
    return null;
  }
  const timeoutRaw = c['timeoutMs'];
  const clockRaw = c['clockOffsetMs'];
  return {
    policyId: String(row['policy_id']),
    workspaceId: String(row['workspace_id']),
    projectId: String(row['project_id']),
    deviceId: String(row['device_id']),
    version: 1,
    revision: Number(row['revision']),
    name: String(row['name']),
    enabled: Boolean(row['enabled']),
    blackout: Boolean(row['blackout']),
    seed: String(row['seed']),
    outbound: outParsed.data,
    inbound: inParsed.data,
    timeoutMs: typeof timeoutRaw === 'number' && Number.isFinite(timeoutRaw) ? timeoutRaw : null,
    clockOffsetMs: typeof clockRaw === 'number' && Number.isFinite(clockRaw) ? clockRaw : 0,
    createdBy: String(row['created_by']),
    createdAt: toIso(row['created_at']),
    updatedAt: toIso(row['updated_at']),
  };
}

async function runNetworkTransaction<T>(
  db: NetworkDbExecutor,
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

/**
 * Authenticated Fastify routes for Phase 23 network condition policies & presets
 * (`NET-001`, `NET-008`, `NET-026`, `NET-027`, `NET-030`).
 *
 * - Enforces workspace membership AND project ownership (`404` on cross-tenant mismatch).
 * - Persists only validated baseline policy configurations & revisions (never derived percentages,
 *   packet animations, or ordinary diagnostic probes).
 * - Uses atomic transactions with optimistic concurrency (`expectedRevision` -> `409`) and writes
 *   authoritative audit events to `public.workspace_audit_events`.
 * - Honestly reports `storageStatus: 'not_enabled_live'` / `503` when `postgresManager` is absent
 *   or the Phase 23 migration has not yet been applied live (`42P01`).
 */
export function registerNetworkRoutes(app: FastifyInstance, deps: NetworkRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    action:
      | 'network:read-policy'
      | 'network:create-policy'
      | 'network:update-policy'
      | 'network:disable-faults'
      | 'network:inspect-events',
  ): Promise<{ workspaceId: string; projectId: string }> {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'NETWORK_STORAGE_UNAVAILABLE',
        'Authoritative network policy storage is not configured.',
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
        'Insufficient permission for network condition operation.',
      );
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspace.id,
      projectId,
    );
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    return { workspaceId: workspace.id, projectId: project.id };
  }

  async function upsertPolicy(
    scope: { workspaceId: string; projectId: string },
    deviceId: string,
    actorId: string,
    requestId: string,
    data: z.infer<typeof savePolicyBodySchema>,
  ): Promise<PersistedNetworkPolicyDto> {
    const db = deps.postgresManager;
    if (!db) {
      throw new AppError(
        503,
        'NETWORK_STORAGE_UNAVAILABLE',
        'Authoritative PostgreSQL network policy storage is not configured in this runtime.',
      );
    }

    try {
      return await runNetworkTransaction(db, async (tx) => {
        // Verify device belongs to exact (workspace_id, project_id) scope (prevents cross-project assignment).
        const devRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.devices
           WHERE workspace_id = $1 AND project_id = $2 AND id = $3`,
          [scope.workspaceId, scope.projectId, deviceId],
        );
        if (devRes.rows.length === 0) {
          throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found in this project.');
        }

        const existingRes = await tx.query<{ policy_id: string; revision: number }>(
          `SELECT policy_id, revision FROM public.network_condition_policies
           WHERE workspace_id = $1 AND project_id = $2 AND device_id = $3
           FOR UPDATE`,
          [scope.workspaceId, scope.projectId, deviceId],
        );
        const existing = existingRes.rows[0];

        if (existing && data.expectedRevision !== undefined && Number(existing.revision) !== data.expectedRevision) {
          throw new AppError(
            409,
            'POLICY_REVISION_CONFLICT',
            `Network policy was updated concurrently (current revision v${existing.revision}). Refresh and review before saving.`,
          );
        }

        const conditions = {
          outbound: data.outbound,
          inbound: data.inbound,
          timeoutMs: data.timeoutMs,
          clockOffsetMs: data.clockOffsetMs,
        };

        let savedRow: Record<string, unknown> | undefined;
        let auditAction: string;

        if (!existing) {
          const insertRes = await tx.query<Record<string, unknown>>(
            `INSERT INTO public.network_condition_policies
               (workspace_id, project_id, device_id, version, revision, name, enabled, blackout, seed, conditions, created_by)
             VALUES ($1, $2, $3, 1, 1, $4, $5, $6, $7, $8::jsonb, $9)
             RETURNING policy_id, workspace_id, project_id, device_id, version, revision, name, enabled, blackout, seed, conditions, created_by, created_at, updated_at`,
            [
              scope.workspaceId,
              scope.projectId,
              deviceId,
              data.name,
              data.enabled,
              data.blackout,
              data.seed,
              JSON.stringify(conditions),
              actorId,
            ],
          );
          savedRow = insertRes.rows[0];
          auditAction = 'network.policy.created';
        } else {
          const updateRes = await tx.query<Record<string, unknown>>(
            `UPDATE public.network_condition_policies
             SET name = $4,
                 enabled = $5,
                 blackout = $6,
                 seed = $7,
                 conditions = $8::jsonb,
                 revision = revision + 1,
                 updated_at = now()
             WHERE workspace_id = $1 AND project_id = $2 AND device_id = $3
             RETURNING policy_id, workspace_id, project_id, device_id, version, revision, name, enabled, blackout, seed, conditions, created_by, created_at, updated_at`,
            [
              scope.workspaceId,
              scope.projectId,
              deviceId,
              data.name,
              data.enabled,
              data.blackout,
              data.seed,
              JSON.stringify(conditions),
            ],
          );
          savedRow = updateRes.rows[0];
          auditAction = data.blackout
            ? 'network.isolation.enabled'
            : data.enabled
              ? 'network.policy.updated'
              : 'network.policy.disabled';
        }

        const mapped = savedRow ? mapPolicyRow(savedRow) : null;
        if (!mapped) {
          throw new AppError(500, 'POLICY_MAPPING_ERROR', 'Failed to read saved network policy.');
        }

        // Write sanitized audit record atomically within the same transaction.
        await tx.query(
          `INSERT INTO public.workspace_audit_events
             (workspace_id, actor_id, action, resource_type, resource_id, outcome, metadata, request_id)
           VALUES ($1, $2, $3, 'network_policy', $4, 'success', $5::jsonb, $6)`,
          [
            scope.workspaceId,
            actorId,
            auditAction,
            mapped.policyId,
            JSON.stringify({
              projectId: scope.projectId,
              deviceId,
              policyName: mapped.name,
              revision: mapped.revision,
              enabled: mapped.enabled,
              blackout: mapped.blackout,
            }),
            requestId.slice(0, 128),
          ],
        );

        return mapped;
      });
    } catch (err) {
      if (isMissingTableError(err)) {
        throw new AppError(
          503,
          'NETWORK_STORAGE_UNAVAILABLE',
          'PostgreSQL network policy tables are not yet migrated in this environment.',
        );
      }
      throw err;
    }
  }

  // Built-in presets remain static shared code configuration (never duplicated per user in DB).
  app.get('/v1/projects/:projectId/network/presets', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const workspaceId = (request.query as Record<string, unknown> | null)?.['workspaceId'];
    if (typeof workspaceId !== 'string' || !z.string().uuid().safeParse(workspaceId).success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    await requireAccess(token, workspaceId, params.data.projectId, auth.userId, 'network:read-policy');
    return { projectId: params.data.projectId, presets: NETWORK_PRESETS_V1 };
  });

  app.get('/v1/projects/:projectId/network/policies', guard, async (request) => {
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
      'network:read-policy',
    );

    if (!deps.postgresManager) {
      return { projectId: scope.projectId, policies: [], storageStatus: 'not_enabled_live' as const };
    }

    try {
      const res = await deps.postgresManager.query<Record<string, unknown>>(
        `SELECT policy_id, workspace_id, project_id, device_id, version, revision, name, enabled, blackout, seed, conditions, created_by, created_at, updated_at
         FROM public.network_condition_policies
         WHERE workspace_id = $1 AND project_id = $2
         ORDER BY updated_at DESC`,
        [scope.workspaceId, scope.projectId],
      );
      const policies = res.rows
        .map(mapPolicyRow)
        .filter((p): p is PersistedNetworkPolicyDto => p !== null);
      return { projectId: scope.projectId, policies, storageStatus: 'live' as const };
    } catch (err) {
      if (isMissingTableError(err)) {
        return { projectId: scope.projectId, policies: [], storageStatus: 'not_enabled_live' as const };
      }
      throw err;
    }
  });

  app.put('/v1/projects/:projectId/network/policies/:deviceId', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = policyDeviceParamsSchema.safeParse(request.params);
    if (!params.success) {
      throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId or deviceId.');
    }

    const body = savePolicyBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid network policy payload.',
      );
    }

    const scope = await requireAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'network:update-policy',
    );
    const policy = await upsertPolicy(
      scope,
      params.data.deviceId,
      auth.userId,
      String(request.id),
      body.data,
    );
    return { policy, storageStatus: 'live' as const };
  });

  app.post('/v1/projects/:projectId/network/policies', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = createPolicyBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        body.error.issues[0]?.message ?? 'Invalid network policy payload.',
      );
    }

    const scope = await requireAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'network:create-policy',
    );
    const { deviceId, ...policyBody } = body.data;
    const policy = await upsertPolicy(
      scope,
      deviceId,
      auth.userId,
      String(request.id),
      policyBody,
    );
    return reply.status(201).send({ policy, storageStatus: 'live' as const });
  });

  app.post('/v1/projects/:projectId/network/policies/disable-all', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const body = disableAllBodySchema.safeParse(request.body);
    if (!body.success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }

    const scope = await requireAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'network:disable-faults',
    );

    const db = deps.postgresManager;
    if (!db) {
      return {
        projectId: scope.projectId,
        disabledCount: 0,
        storageStatus: 'not_enabled_live' as const,
      };
    }

    try {
      const disabledCount = await runNetworkTransaction(db, async (tx) => {
        const res = await tx.query<{ policy_id: string }>(
          `UPDATE public.network_condition_policies
           SET enabled = false,
               blackout = false,
               revision = revision + 1,
               updated_at = now()
           WHERE workspace_id = $1 AND project_id = $2 AND (enabled = true OR blackout = true)
           RETURNING policy_id`,
          [scope.workspaceId, scope.projectId],
        );

        await tx.query(
          `INSERT INTO public.workspace_audit_events
             (workspace_id, actor_id, action, resource_type, resource_id, outcome, metadata, request_id)
           VALUES ($1, $2, 'network.policy.emergency_disable', 'project', $3, 'success', $4::jsonb, $5)`,
          [
            scope.workspaceId,
            auth.userId,
            scope.projectId,
            JSON.stringify({
              projectId: scope.projectId,
              disabledCount: res.rows.length,
            }),
            String(request.id).slice(0, 128),
          ],
        );

        return res.rows.length;
      });
      return {
        projectId: scope.projectId,
        disabledCount,
        storageStatus: 'live' as const,
      };
    } catch (err) {
      if (isMissingTableError(err)) {
        return {
          projectId: scope.projectId,
          disabledCount: 0,
          storageStatus: 'not_enabled_live' as const,
        };
      }
      throw err;
    }
  });

  // Bounded selective fault history (ordinary runtime packet decisions stay in memory).
  app.get('/v1/projects/:projectId/network/events', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const query = eventsQuerySchema.safeParse(request.query);
    if (!query.success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const scope = await requireAccess(
      token,
      query.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'network:inspect-events',
    );

    if (!deps.postgresManager) {
      return { projectId: scope.projectId, events: [], storageStatus: 'not_enabled_live' as const };
    }

    try {
      const res = query.data.deviceId
        ? await deps.postgresManager.query<Record<string, unknown>>(
            `SELECT decision_id, device_id, execution_id, correlation_id, direction, outcome, injected_delay_ms, copy_index, seed, reason, observed_at
             FROM public.network_fault_events
             WHERE workspace_id = $1 AND project_id = $2 AND device_id = $3
             ORDER BY observed_at DESC
             LIMIT $4`,
            [scope.workspaceId, scope.projectId, query.data.deviceId, query.data.limit],
          )
        : await deps.postgresManager.query<Record<string, unknown>>(
            `SELECT decision_id, device_id, execution_id, correlation_id, direction, outcome, injected_delay_ms, copy_index, seed, reason, observed_at
             FROM public.network_fault_events
             WHERE workspace_id = $1 AND project_id = $2
             ORDER BY observed_at DESC
             LIMIT $3`,
            [scope.workspaceId, scope.projectId, query.data.limit],
          );

      return {
        projectId: scope.projectId,
        storageStatus: 'live' as const,
        events: res.rows.map((r) => ({
          decisionId: String(r['decision_id']),
          deviceId: String(r['device_id']),
          executionId: String(r['execution_id']),
          correlationId: String(r['correlation_id']),
          direction: String(r['direction']),
          outcome: String(r['outcome']),
          injectedDelayMs: Number(r['injected_delay_ms']),
          copyIndex: Number(r['copy_index']),
          seed: String(r['seed']),
          reason: String(r['reason']),
          observedAt: toIso(r['observed_at']),
        })),
      };
    } catch (err) {
      if (isMissingTableError(err)) {
        return { projectId: scope.projectId, events: [], storageStatus: 'not_enabled_live' as const };
      }
      throw err;
    }
  });
}
