import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CURRENCY_SCALES,
  DOMAIN_CHAOS_ACTIONS,
  DOMAIN_CHAOS_ASSERTIONS,
  DOMAIN_TEMPLATES_V1,
  analyzeSchemaCompatibility,
  parseCsvSafe,
  type CollectionSchemaV1,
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

export type DatasetDbExecutor = DbExecutor & TransactionConnector;

export interface DatasetRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly postgresManager?: DatasetDbExecutor | null;
}

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();
const workspaceQuerySchema = z.object({ workspaceId: z.string().uuid() }).strict();

const generationRunBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    collectionId: z.string().uuid(),
    generatorId: z.string().trim().min(1).max(80),
    generatorVersion: z.number().int().min(1).max(100).default(1),
    seed: z.string().trim().min(1).max(128),
    schemaVersion: z.number().int().min(1).max(1000).default(1),
    configFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    requestedCount: z.number().int().min(0).max(10_000),
    actualCount: z.number().int().min(0).max(10_000),
  })
  .strict();

const importJobBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    collectionId: z.string().uuid(),
    atomicityMode: z.enum(['all_or_nothing', 'per_record', 'chunk_transaction', 'async_job']),
    duplicatePolicy: z.enum(['reject', 'skip', 'create_new', 'update', 'manual_review']),
    lifecycle: z.enum(['validated', 'committed', 'partial', 'failed']),
    totalItems: z.number().int().min(0).max(10_000),
    committedCount: z.number().int().min(0).max(10_000),
    rejectedCount: z.number().int().min(0).max(10_000),
  })
  .strict();

const inventoryExecuteBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    operationId: z.string().trim().min(1).max(120),
    commandType: z.enum([
      'inventory.receive',
      'inventory.sell',
      'inventory.adjust',
      'inventory.transfer',
    ]),
    productId: z.string().trim().min(1).max(120),
    warehouseId: z.string().trim().min(1).max(120),
    destinationWarehouseId: z.string().trim().min(1).max(120).optional(),
    quantity: z.number().int().positive().max(1_000_000_000),
    adjustmentSign: z.enum(['increase', 'decrease']).optional(),
    reason: z.string().trim().max(240).nullable().optional(),
  })
  .strict();

const ledgerEntrySchema = z
  .object({
    accountCode: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[a-zA-Z0-9._:-]+$/),
    accountName: z.string().trim().min(1).max(120).optional(),
    accountKind: z.enum(['asset', 'liability', 'equity', 'income', 'expense']).optional(),
    allowNegativeBalance: z.boolean().optional(),
    direction: z.enum(['debit', 'credit']),
    amountMinor: z.string().regex(/^[1-9][0-9]{0,28}$/),
  })
  .strict();

const ledgerPostBodySchema = z
  .object({
    workspaceId: z.string().uuid(),
    operationId: z.string().trim().min(1).max(120),
    currency: z.string().regex(/^[A-Z]{3}$/),
    description: z.string().trim().min(1).max(240),
    entries: z.array(ledgerEntrySchema).min(2).max(50),
  })
  .strict();

async function runDatasetTransaction<T>(
  db: DatasetDbExecutor,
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

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/**
 * Signed balance delta per accounting equation (exact `BigInt` minor units, zero float math).
 * Assets/Expenses increase on debit; Liabilities/Equity/Income increase on credit.
 */
function signedAccountDelta(
  kind: 'asset' | 'liability' | 'equity' | 'income' | 'expense',
  direction: 'debit' | 'credit',
  amount: bigint,
): bigint {
  const debitNormal = kind === 'asset' || kind === 'expense';
  return direction === 'debit' ? (debitNormal ? amount : -amount) : debitNormal ? -amount : amount;
}

/**
 * Authenticated Fastify endpoints for Dataset & Transaction Studio (`DATA-001`–`DATA-035`).
 *
 * - Strictly enforces workspace membership AND project ownership (`404` on mismatch).
 * - Never exposes arbitrary SQL or untrusted executable scripts (`DATA-004`, `DATA-032`).
 * - Reuses existing Phase 25 PostgreSQL tables with atomic transactions (`withTransaction`),
 *   exact `BigInt` double-entry balances, advisory-locked non-negative inventory checks,
 *   and operation-level idempotency.
 * - Returns honest `503 DATASET_STORAGE_UNAVAILABLE` when `postgresManager` is absent.
 */
export function registerDatasetRoutes(app: FastifyInstance, deps: DatasetRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  async function requireAccess(
    token: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    action:
      | 'datasets:read'
      | 'datasets:import'
      | 'datasets:inspect-invariants'
      | 'schemas:read'
      | 'transactions:inspect'
      | 'transactions:execute',
  ) {
    if (!deps.governanceRepository) {
      throw new AppError(
        503,
        'DATASET_STORAGE_UNAVAILABLE',
        'Authoritative dataset storage is not configured.',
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
      resourceType: 'dataset',
      resourceId: project.id,
      workspaceId: workspace.id,
      workspaceRole: membership.role,
      workspaceStatus: workspace.status,
      membershipStatus: membership.status,
      projectStatus: project.status,
    });
    if (!decision.allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permission for dataset operation.');
    }
    return { workspace, project };
  }

  function requireDb(): DatasetDbExecutor {
    const db = deps.postgresManager ?? null;
    if (!db) {
      throw new AppError(
        503,
        'DATASET_STORAGE_UNAVAILABLE',
        'Authoritative PostgreSQL Phase 25 persistence is not enabled in this runtime.',
      );
    }
    return db;
  }

  async function verifyCollectionInProject(
    executor: DbExecutor,
    workspaceId: string,
    projectId: string,
    collectionId: string,
  ): Promise<void> {
    const col = await executor.query<{ id: string }>(
      `SELECT id FROM public.collections
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3`,
      [workspaceId, projectId, collectionId],
    );
    if (!col.rows[0]) {
      throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found in this project.');
    }
  }

  app.get('/v1/projects/:projectId/datasets/templates', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const query = workspaceQuerySchema.safeParse(request.query ?? {});
    if (!query.success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const { project } = await requireAccess(
      token,
      query.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'datasets:read',
    );
    return {
      projectId: project.id,
      templates: DOMAIN_TEMPLATES_V1,
    };
  });

  app.get('/v1/projects/:projectId/datasets/runs', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const query = workspaceQuerySchema.safeParse(request.query ?? {});
    if (!query.success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const { workspace, project } = await requireAccess(
      token,
      query.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'datasets:read',
    );

    const db = deps.postgresManager ?? null;
    if (!db) {
      return {
        projectId: project.id,
        storageStatus: 'not_enabled_live' as const,
        generationRuns: [],
        importJobs: [],
      };
    }

    const [genRes, impRes] = await Promise.all([
      db.query<Record<string, unknown>>(
        `SELECT r.run_id, r.collection_id, c.name AS collection_name, c.slug AS collection_slug,
                r.generator_id, r.generator_version, r.seed, r.schema_version,
                r.config_fingerprint, r.requested_count, r.actual_count, r.created_at
         FROM public.dataset_generation_runs r
         LEFT JOIN public.collections c
           ON c.id = r.collection_id AND c.workspace_id = r.workspace_id AND c.project_id = r.project_id
         WHERE r.workspace_id = $1 AND r.project_id = $2
         ORDER BY r.created_at DESC
         LIMIT 50`,
        [workspace.id, project.id],
      ),
      db.query<Record<string, unknown>>(
        `SELECT j.job_id, j.collection_id, c.name AS collection_name, c.slug AS collection_slug,
                j.atomicity_mode, j.duplicate_policy, j.lifecycle,
                j.total_items, j.committed_count, j.rejected_count, j.created_at, j.updated_at
         FROM public.dataset_import_jobs j
         LEFT JOIN public.collections c
           ON c.id = j.collection_id AND c.workspace_id = j.workspace_id AND c.project_id = j.project_id
         WHERE j.workspace_id = $1 AND j.project_id = $2
         ORDER BY j.created_at DESC
         LIMIT 50`,
        [workspace.id, project.id],
      ),
    ]);

    return {
      projectId: project.id,
      storageStatus: 'live' as const,
      generationRuns: genRes.rows.map((r) => ({
        runId: String(r['run_id']),
        collectionId: String(r['collection_id']),
        collectionName: typeof r['collection_name'] === 'string' ? r['collection_name'] : null,
        collectionSlug: typeof r['collection_slug'] === 'string' ? r['collection_slug'] : null,
        generatorId: String(r['generator_id']),
        generatorVersion: Number(r['generator_version']),
        seed: String(r['seed']),
        schemaVersion: Number(r['schema_version']),
        configFingerprint: String(r['config_fingerprint']),
        requestedCount: Number(r['requested_count']),
        actualCount: Number(r['actual_count']),
        createdAt: toIso(r['created_at']),
      })),
      importJobs: impRes.rows.map((j) => ({
        jobId: String(j['job_id']),
        collectionId: String(j['collection_id']),
        collectionName: typeof j['collection_name'] === 'string' ? j['collection_name'] : null,
        collectionSlug: typeof j['collection_slug'] === 'string' ? j['collection_slug'] : null,
        atomicityMode: String(j['atomicity_mode']),
        duplicatePolicy: String(j['duplicate_policy']),
        lifecycle: String(j['lifecycle']),
        totalItems: Number(j['total_items']),
        committedCount: Number(j['committed_count']),
        rejectedCount: Number(j['rejected_count']),
        createdAt: toIso(j['created_at']),
        updatedAt: toIso(j['updated_at']),
      })),
    };
  });

  app.post('/v1/projects/:projectId/datasets/generation-runs', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const body = generationRunBodySchema.safeParse(request.body ?? {});
    if (!body.success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Invalid generation run metadata.');
    }

    const { workspace, project } = await requireAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'datasets:import',
    );
    const db = requireDb();

    await verifyCollectionInProject(db, workspace.id, project.id, body.data.collectionId);
    const res = await db.query<Record<string, unknown>>(
      `INSERT INTO public.dataset_generation_runs (
         workspace_id, project_id, collection_id, generator_id, generator_version,
         seed, schema_version, config_fingerprint, requested_count, actual_count
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING run_id, collection_id, generator_id, generator_version, seed,
                 schema_version, config_fingerprint, requested_count, actual_count, created_at`,
      [
        workspace.id,
        project.id,
        body.data.collectionId,
        body.data.generatorId,
        body.data.generatorVersion,
        body.data.seed,
        body.data.schemaVersion,
        body.data.configFingerprint,
        body.data.requestedCount,
        body.data.actualCount,
      ],
    );
    const row = res.rows[0];
    if (!row) throw new AppError(500, 'DATASET_RUN_FAILED', 'Failed to record generation run.');
    return reply.status(201).send({
      run: {
        runId: String(row['run_id']),
        collectionId: String(row['collection_id']),
        generatorId: String(row['generator_id']),
        generatorVersion: Number(row['generator_version']),
        seed: String(row['seed']),
        schemaVersion: Number(row['schema_version']),
        configFingerprint: String(row['config_fingerprint']),
        requestedCount: Number(row['requested_count']),
        actualCount: Number(row['actual_count']),
        createdAt: toIso(row['created_at']),
      },
    });
  });

  app.post('/v1/projects/:projectId/datasets/import-jobs', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const body = importJobBodySchema.safeParse(request.body ?? {});
    if (!body.success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Invalid import job metadata.');
    }

    const { workspace, project } = await requireAccess(
      token,
      body.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'datasets:import',
    );
    const db = requireDb();

    await verifyCollectionInProject(db, workspace.id, project.id, body.data.collectionId);
    const res = await db.query<Record<string, unknown>>(
      `INSERT INTO public.dataset_import_jobs (
         workspace_id, project_id, collection_id, atomicity_mode, duplicate_policy,
         lifecycle, total_items, committed_count, rejected_count
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING job_id, collection_id, atomicity_mode, duplicate_policy, lifecycle,
                 total_items, committed_count, rejected_count, created_at, updated_at`,
      [
        workspace.id,
        project.id,
        body.data.collectionId,
        body.data.atomicityMode,
        body.data.duplicatePolicy,
        body.data.lifecycle,
        body.data.totalItems,
        body.data.committedCount,
        body.data.rejectedCount,
      ],
    );
    const row = res.rows[0];
    if (!row) throw new AppError(500, 'IMPORT_JOB_FAILED', 'Failed to record import job.');
    return reply.status(201).send({
      job: {
        jobId: String(row['job_id']),
        collectionId: String(row['collection_id']),
        atomicityMode: String(row['atomicity_mode']),
        duplicatePolicy: String(row['duplicate_policy']),
        lifecycle: String(row['lifecycle']),
        totalItems: Number(row['total_items']),
        committedCount: Number(row['committed_count']),
        rejectedCount: Number(row['rejected_count']),
        createdAt: toIso(row['created_at']),
        updatedAt: toIso(row['updated_at']),
      },
    });
  });

  app.get('/v1/projects/:projectId/datasets/inventory/movements', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const query = workspaceQuerySchema.safeParse(request.query ?? {});
    if (!query.success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const { workspace, project } = await requireAccess(
      token,
      query.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'transactions:inspect',
    );
    const db = deps.postgresManager ?? null;
    if (!db) {
      return {
        projectId: project.id,
        storageStatus: 'not_enabled_live' as const,
        movements: [],
        positions: [],
      };
    }

    const [movRes, posRes] = await Promise.all([
      db.query<Record<string, unknown>>(
        `SELECT movement_id, operation_id, command_type, product_id, warehouse_id,
                quantity_delta, transfer_group_id, reverses_movement_id, reason, created_at
         FROM public.inventory_movements
         WHERE workspace_id = $1 AND project_id = $2
         ORDER BY created_at DESC, movement_id DESC
         LIMIT 100`,
        [workspace.id, project.id],
      ),
      db.query<Record<string, unknown>>(
        `SELECT product_id, warehouse_id, SUM(quantity_delta)::bigint AS on_hand
         FROM public.inventory_movements
         WHERE workspace_id = $1 AND project_id = $2
         GROUP BY product_id, warehouse_id
         ORDER BY product_id ASC, warehouse_id ASC`,
        [workspace.id, project.id],
      ),
    ]);

    return {
      projectId: project.id,
      storageStatus: 'live' as const,
      movements: movRes.rows.map((m) => ({
        movementId: String(m['movement_id']),
        operationId: String(m['operation_id']),
        commandType: String(m['command_type']),
        productId: String(m['product_id']),
        warehouseId: String(m['warehouse_id']),
        quantityDelta: Number(m['quantity_delta']),
        transferGroupId:
          typeof m['transfer_group_id'] === 'string' ? m['transfer_group_id'] : null,
        reversesMovementId:
          typeof m['reverses_movement_id'] === 'string' ? m['reverses_movement_id'] : null,
        reason: typeof m['reason'] === 'string' ? m['reason'] : null,
        createdAt: toIso(m['created_at']),
      })),
      positions: posRes.rows.map((p) => ({
        productId: String(p['product_id']),
        warehouseId: String(p['warehouse_id']),
        onHand: Number(p['on_hand']),
      })),
    };
  });

  app.post('/v1/projects/:projectId/datasets/inventory/execute', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const body = inventoryExecuteBodySchema.safeParse(request.body ?? {});
    if (!body.success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Invalid inventory command payload.');
    }

    const d = body.data;
    if (
      d.commandType === 'inventory.transfer' &&
      (!d.destinationWarehouseId || d.destinationWarehouseId === d.warehouseId)
    ) {
      throw new AppError(
        400,
        'INVALID_TRANSFER',
        'Transfers require a distinct destinationWarehouseId.',
      );
    }

    const { workspace, project } = await requireAccess(
      token,
      d.workspaceId,
      params.data.projectId,
      auth.userId,
      'transactions:execute',
    );
    const db = requireDb();

    const outcome = await runDatasetTransaction(db, async (tx) => {
      // Idempotency check inside the transaction before mutating stock.
      const existing = await tx.query<Record<string, unknown>>(
        `SELECT movement_id, operation_id, command_type, product_id, warehouse_id,
                quantity_delta, transfer_group_id, reason, created_at
         FROM public.inventory_movements
         WHERE workspace_id = $1 AND project_id = $2 AND operation_id = $3
         ORDER BY created_at ASC`,
        [workspace.id, project.id, d.operationId],
      );
      if (existing.rows.length > 0) {
        return {
          status: 'duplicate' as const,
          movements: existing.rows.map((m) => ({
            movementId: String(m['movement_id']),
            operationId: String(m['operation_id']),
            commandType: String(m['command_type']),
            productId: String(m['product_id']),
            warehouseId: String(m['warehouse_id']),
            quantityDelta: Number(m['quantity_delta']),
            transferGroupId:
              typeof m['transfer_group_id'] === 'string' ? m['transfer_group_id'] : null,
            reason: typeof m['reason'] === 'string' ? m['reason'] : null,
            createdAt: toIso(m['created_at']),
          })),
        };
      }

      // Deterministic transaction-scoped advisory lock per (project, product, warehouse)
      // prevents concurrent overselling races (`DATA-016`).
      const lockKeys = [
        d.warehouseId,
        ...(d.commandType === 'inventory.transfer' && d.destinationWarehouseId
          ? [d.destinationWarehouseId]
          : []),
      ].sort();
      for (const wh of lockKeys) {
        await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
          `${workspace.id}:${project.id}:${d.productId}:${wh}`,
        ]);
      }

      const sourceDelta =
        d.commandType === 'inventory.receive'
          ? d.quantity
          : d.commandType === 'inventory.adjust'
            ? d.adjustmentSign === 'decrease'
              ? -d.quantity
              : d.quantity
            : -d.quantity;

      if (sourceDelta < 0) {
        const balRes = await tx.query<{ on_hand: string }>(
          `SELECT COALESCE(SUM(quantity_delta), 0)::bigint AS on_hand
           FROM public.inventory_movements
           WHERE workspace_id = $1 AND project_id = $2
             AND product_id = $3 AND warehouse_id = $4`,
          [workspace.id, project.id, d.productId, d.warehouseId],
        );
        const onHand = BigInt(balRes.rows[0]?.on_hand ?? '0');
        if (onHand + BigInt(sourceDelta) < 0n) {
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `Insufficient stock in ${d.warehouseId} (on hand: ${onHand.toString()}, requested delta: ${sourceDelta}).`,
          );
        }
      }

      const transferGroupId =
        d.commandType === 'inventory.transfer' ? `trf_${d.operationId}` : null;
      const inserted = await tx.query<Record<string, unknown>>(
        `INSERT INTO public.inventory_movements (
           workspace_id, project_id, operation_id, command_type, product_id,
           warehouse_id, quantity_delta, transfer_group_id, reason
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING movement_id, operation_id, command_type, product_id, warehouse_id,
                   quantity_delta, transfer_group_id, reason, created_at`,
        [
          workspace.id,
          project.id,
          d.operationId,
          d.commandType,
          d.productId,
          d.warehouseId,
          sourceDelta,
          transferGroupId,
          d.reason ?? null,
        ],
      );

      const rows = [...inserted.rows];
      if (d.commandType === 'inventory.transfer' && d.destinationWarehouseId) {
        const destInserted = await tx.query<Record<string, unknown>>(
          `INSERT INTO public.inventory_movements (
             workspace_id, project_id, operation_id, command_type, product_id,
             warehouse_id, quantity_delta, transfer_group_id, reason
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           RETURNING movement_id, operation_id, command_type, product_id, warehouse_id,
                     quantity_delta, transfer_group_id, reason, created_at`,
          [
            workspace.id,
            project.id,
            d.operationId,
            d.commandType,
            d.productId,
            d.destinationWarehouseId,
            d.quantity,
            transferGroupId,
            d.reason ?? null,
          ],
        );
        rows.push(...destInserted.rows);
      }

      return {
        status: 'accepted' as const,
        movements: rows.map((m) => ({
          movementId: String(m['movement_id']),
          operationId: String(m['operation_id']),
          commandType: String(m['command_type']),
          productId: String(m['product_id']),
          warehouseId: String(m['warehouse_id']),
          quantityDelta: Number(m['quantity_delta']),
          transferGroupId:
            typeof m['transfer_group_id'] === 'string' ? m['transfer_group_id'] : null,
          reason: typeof m['reason'] === 'string' ? m['reason'] : null,
          createdAt: toIso(m['created_at']),
        })),
      };
    });

    return reply.status(outcome.status === 'duplicate' ? 200 : 201).send(outcome);
  });

  app.get('/v1/projects/:projectId/invariants', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const query = workspaceQuerySchema.safeParse(request.query ?? {});
    if (!query.success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const { workspace, project } = await requireAccess(
      token,
      query.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'datasets:inspect-invariants',
    );
    const db = deps.postgresManager ?? null;
    if (!db) {
      return {
        projectId: project.id,
        supportedActions: DOMAIN_CHAOS_ACTIONS,
        supportedAssertions: DOMAIN_CHAOS_ASSERTIONS,
        storageStatus: 'not_enabled_live' as const,
        evaluations: [],
      };
    }

    const [negRes, trialRes] = await Promise.all([
      db.query<{ neg_count: string }>(
        `SELECT COUNT(*)::text AS neg_count
         FROM (
           SELECT product_id, warehouse_id
           FROM public.inventory_movements
           WHERE workspace_id = $1 AND project_id = $2
           GROUP BY product_id, warehouse_id
           HAVING SUM(quantity_delta) < 0
         ) t`,
        [workspace.id, project.id],
      ),
      db.query<{ currency: string; debits: string; credits: string }>(
        `SELECT t.currency,
                COALESCE(SUM(CASE WHEN e.direction = 'debit' THEN e.amount_minor ELSE 0 END), 0)::text AS debits,
                COALESCE(SUM(CASE WHEN e.direction = 'credit' THEN e.amount_minor ELSE 0 END), 0)::text AS credits
         FROM public.journal_transactions t
         JOIN public.journal_entries e ON e.transaction_id = t.transaction_id
         WHERE t.workspace_id = $1 AND t.project_id = $2
         GROUP BY t.currency`,
        [workspace.id, project.id],
      ),
    ]);

    const negativePositions = Number(negRes.rows[0]?.neg_count ?? '0');
    const unbalanced = trialRes.rows.filter((r) => BigInt(r.debits) !== BigInt(r.credits));

    return {
      projectId: project.id,
      supportedActions: DOMAIN_CHAOS_ACTIONS,
      supportedAssertions: DOMAIN_CHAOS_ASSERTIONS,
      storageStatus: 'live' as const,
      evaluations: [
        {
          invariantId: 'inventory.non_negative',
          status: negativePositions === 0 ? 'PASS' : 'FAIL',
          actual:
            negativePositions === 0
              ? 'All persisted positions >= 0'
              : `${negativePositions} negative position(s)`,
        },
        {
          invariantId: 'ledger.balanced_trial_balance',
          status: unbalanced.length === 0 ? 'PASS' : 'FAIL',
          actual:
            unbalanced.length === 0
              ? `${trialRes.rows.length} currency trial balance(s) balanced`
              : `${unbalanced.length} unbalanced currency trial balance(s)`,
        },
      ],
    };
  });

  app.post('/v1/projects/:projectId/schemas/compatibility', guard, async (request) => {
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
    await requireAccess(token, workspaceId, params.data.projectId, auth.userId, 'schemas:read');

    const fromSchema = body?.['fromSchema'] as CollectionSchemaV1 | undefined;
    const toSchema = body?.['toSchema'] as CollectionSchemaV1 | undefined;
    if (
      !fromSchema ||
      !toSchema ||
      !Array.isArray(fromSchema.fields) ||
      !Array.isArray(toSchema.fields)
    ) {
      throw new AppError(
        400,
        'INVALID_REQUEST',
        'fromSchema and toSchema with fields are required.',
      );
    }
    return analyzeSchemaCompatibility(fromSchema, toSchema);
  });

  app.post('/v1/projects/:projectId/imports/validate', guard, async (request) => {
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
    await requireAccess(token, workspaceId, params.data.projectId, auth.userId, 'datasets:import');

    const csvText = body?.['csv'];
    if (typeof csvText !== 'string') {
      throw new AppError(400, 'INVALID_REQUEST', 'csv string field is required.');
    }
    const parsed = parseCsvSafe(csvText);
    return {
      ok: parsed.ok,
      headers: parsed.headers,
      rowCount: parsed.rows.length,
      issues: parsed.issues,
    };
  });

  app.get('/v1/projects/:projectId/transactions', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');
    const query = workspaceQuerySchema.safeParse(request.query ?? {});
    if (!query.success) {
      throw new AppError(400, 'INVALID_QUERY', 'Valid workspaceId query parameter required.');
    }

    const { workspace, project } = await requireAccess(
      token,
      query.data.workspaceId,
      params.data.projectId,
      auth.userId,
      'transactions:inspect',
    );
    const db = deps.postgresManager ?? null;
    if (!db) {
      return {
        projectId: project.id,
        transactions: [],
        accounts: [],
        storageStatus: 'not_enabled_live' as const,
      };
    }

    const [txRes, entryRes, acctRes] = await Promise.all([
      db.query<Record<string, unknown>>(
        `SELECT transaction_id, operation_id, currency, description, status,
                reverses_transaction_id, posted_at
         FROM public.journal_transactions
         WHERE workspace_id = $1 AND project_id = $2
         ORDER BY posted_at DESC, transaction_id DESC
         LIMIT 100`,
        [workspace.id, project.id],
      ),
      db.query<Record<string, unknown>>(
        `SELECT e.entry_id, e.transaction_id, e.account_id, a.account_code,
                e.direction, e.amount_minor::text AS amount_minor
         FROM public.journal_entries e
         JOIN public.ledger_accounts a ON a.account_id = e.account_id
         WHERE e.workspace_id = $1 AND e.project_id = $2
         ORDER BY e.created_at ASC, e.entry_id ASC
         LIMIT 500`,
        [workspace.id, project.id],
      ),
      db.query<Record<string, unknown>>(
        `SELECT account_id, account_code, name, currency, kind, allow_negative_balance,
                balance_minor::text AS balance_minor
         FROM public.ledger_accounts
         WHERE workspace_id = $1 AND project_id = $2
         ORDER BY account_code ASC`,
        [workspace.id, project.id],
      ),
    ]);

    const entriesByTx = new Map<string, Record<string, unknown>[]>();
    for (const e of entryRes.rows) {
      const txId = String(e['transaction_id']);
      const list = entriesByTx.get(txId);
      if (list) list.push(e);
      else entriesByTx.set(txId, [e]);
    }

    return {
      projectId: project.id,
      storageStatus: 'live' as const,
      accounts: acctRes.rows.map((a) => ({
        accountId: String(a['account_id']),
        accountCode: String(a['account_code']),
        name: String(a['name']),
        currency: String(a['currency']),
        kind: String(a['kind']),
        allowNegativeBalance: Boolean(a['allow_negative_balance']),
        balanceMinor: String(a['balance_minor']),
      })),
      transactions: txRes.rows.map((t) => {
        const txId = String(t['transaction_id']);
        return {
          transactionId: txId,
          operationId: String(t['operation_id']),
          currency: String(t['currency']),
          description: String(t['description']),
          status: String(t['status']),
          reversesTransactionId:
            typeof t['reverses_transaction_id'] === 'string'
              ? t['reverses_transaction_id']
              : null,
          postedAt: toIso(t['posted_at']),
          entries: (entriesByTx.get(txId) ?? []).map((e) => ({
            entryId: String(e['entry_id']),
            accountId: String(e['account_id']),
            accountCode: String(e['account_code']),
            direction: String(e['direction']),
            amountMinor: String(e['amount_minor']),
          })),
        };
      }),
    };
  });

  app.post('/v1/projects/:projectId/transactions', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const params = projectParamsSchema.safeParse(request.params);
    if (!params.success) throw new AppError(400, 'INVALID_PARAMS', 'Invalid projectId.');

    const bodyRaw = request.body as Record<string, unknown> | null;
    const workspaceIdRaw = bodyRaw?.['workspaceId'];
    if (typeof workspaceIdRaw !== 'string' || !z.string().uuid().safeParse(workspaceIdRaw).success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Valid workspaceId required.');
    }

    const { workspace, project } = await requireAccess(
      token,
      workspaceIdRaw,
      params.data.projectId,
      auth.userId,
      'transactions:execute',
    );
    const db = requireDb();

    const parsed = ledgerPostBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new AppError(400, 'INVALID_REQUEST', 'Invalid double-entry journal payload.');
    }
    const d = parsed.data;
    if (!(d.currency in CURRENCY_SCALES)) {
      throw new AppError(400, 'UNSUPPORTED_CURRENCY', `Unsupported currency code: ${d.currency}.`);
    }

    // Exact BigInt double-entry balance invariant before opening DB write (`DATA-012`, `DATA-013`).
    let debits = 0n;
    let credits = 0n;
    for (const entry of d.entries) {
      const amount = BigInt(entry.amountMinor);
      if (amount <= 0n) {
        throw new AppError(400, 'INVALID_AMOUNT', 'Entry amountMinor must be strictly positive.');
      }
      if (entry.direction === 'debit') debits += amount;
      else credits += amount;
    }
    if (debits !== credits) {
      throw new AppError(
        400,
        'UNBALANCED_TRANSACTION',
        `Transaction is unbalanced (debits=${debits.toString()}, credits=${credits.toString()}).`,
      );
    }

    const outcome = await runDatasetTransaction(db, async (tx) => {
      const existing = await tx.query<Record<string, unknown>>(
        `SELECT transaction_id, operation_id, currency, description, status, posted_at
         FROM public.journal_transactions
         WHERE workspace_id = $1 AND project_id = $2 AND operation_id = $3`,
        [workspace.id, project.id, d.operationId],
      );
      if (existing.rows[0]) {
        const row = existing.rows[0];
        return {
          status: 'duplicate' as const,
          transaction: {
            transactionId: String(row['transaction_id']),
            operationId: String(row['operation_id']),
            currency: String(row['currency']),
            description: String(row['description']),
            status: String(row['status']),
            postedAt: toIso(row['posted_at']),
          },
        };
      }

      // Ensure referenced project accounts exist and lock in deterministic order (deadlock-free).
      const uniqueCodes = [...new Set(d.entries.map((e) => e.accountCode))].sort();
      const accountRows = new Map<
        string,
        {
          accountId: string;
          kind: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
          currency: string;
          allowNegativeBalance: boolean;
          balanceMinor: bigint;
        }
      >();

      for (const code of uniqueCodes) {
        const sample = d.entries.find((e) => e.accountCode === code);
        await tx.query(
          `INSERT INTO public.ledger_accounts (
             workspace_id, project_id, account_code, name, currency, kind, allow_negative_balance, balance_minor
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,0)
           ON CONFLICT (workspace_id, project_id, account_code) DO NOTHING`,
          [
            workspace.id,
            project.id,
            code,
            sample?.accountName ?? code,
            d.currency,
            sample?.accountKind ?? 'asset',
            sample?.allowNegativeBalance ?? false,
          ],
        );

        const locked = await tx.query<Record<string, unknown>>(
          `SELECT account_id, kind, currency, allow_negative_balance, balance_minor::text AS balance_minor
           FROM public.ledger_accounts
           WHERE workspace_id = $1 AND project_id = $2 AND account_code = $3
           FOR UPDATE`,
          [workspace.id, project.id, code],
        );
        const acct = locked.rows[0];
        if (!acct) {
          throw new AppError(500, 'ACCOUNT_LOCK_FAILED', `Unable to lock ledger account ${code}.`);
        }
        const acctCurrency = String(acct['currency']);
        if (acctCurrency !== d.currency) {
          throw new AppError(
            409,
            'CURRENCY_MISMATCH',
            `Account ${code} uses ${acctCurrency}, expected ${d.currency}.`,
          );
        }
        accountRows.set(code, {
          accountId: String(acct['account_id']),
          kind: String(acct['kind']) as 'asset' | 'liability' | 'equity' | 'income' | 'expense',
          currency: acctCurrency,
          allowNegativeBalance: Boolean(acct['allow_negative_balance']),
          balanceMinor: BigInt(String(acct['balance_minor'] ?? '0')),
        });
      }

      // Compute final per-account balances in BigInt and reject negative balances atomically.
      const netDeltas = new Map<string, bigint>();
      for (const entry of d.entries) {
        const acct = accountRows.get(entry.accountCode);
        if (!acct) {
          throw new AppError(500, 'ACCOUNT_LOCK_FAILED', `Missing locked account ${entry.accountCode}.`);
        }
        const delta = signedAccountDelta(acct.kind, entry.direction, BigInt(entry.amountMinor));
        netDeltas.set(entry.accountCode, (netDeltas.get(entry.accountCode) ?? 0n) + delta);
      }

      for (const [code, delta] of netDeltas.entries()) {
        const acct = accountRows.get(code);
        if (!acct) {
          throw new AppError(500, 'ACCOUNT_LOCK_FAILED', `Missing locked account ${code}.`);
        }
        const nextBalance = acct.balanceMinor + delta;
        if (!acct.allowNegativeBalance && nextBalance < 0n) {
          throw new AppError(
            409,
            'INSUFFICIENT_FUNDS',
            `Account ${code} cannot go negative (balance: ${acct.balanceMinor.toString()}, delta: ${delta.toString()}).`,
          );
        }
        await tx.query(
          `UPDATE public.ledger_accounts
           SET balance_minor = $4::numeric(30, 0)
           WHERE workspace_id = $1 AND project_id = $2 AND account_id = $3`,
          [workspace.id, project.id, acct.accountId, nextBalance.toString()],
        );
      }

      const txInsert = await tx.query<Record<string, unknown>>(
        `INSERT INTO public.journal_transactions (
           workspace_id, project_id, operation_id, currency, description, status
         ) VALUES ($1,$2,$3,$4,$5,'posted')
         RETURNING transaction_id, operation_id, currency, description, status, posted_at`,
        [workspace.id, project.id, d.operationId, d.currency, d.description],
      );
      const txRow = txInsert.rows[0];
      if (!txRow) {
        throw new AppError(500, 'JOURNAL_INSERT_FAILED', 'Failed to persist journal transaction.');
      }
      const txId = String(txRow['transaction_id']);

      for (const entry of d.entries) {
        const acct = accountRows.get(entry.accountCode);
        if (!acct) {
          throw new AppError(500, 'ACCOUNT_LOCK_FAILED', `Missing locked account ${entry.accountCode}.`);
        }
        await tx.query(
          `INSERT INTO public.journal_entries (
             transaction_id, workspace_id, project_id, account_id, direction, amount_minor
           ) VALUES ($1,$2,$3,$4,$5,$6::numeric(30, 0))`,
          [txId, workspace.id, project.id, acct.accountId, entry.direction, entry.amountMinor],
        );
      }

      return {
        status: 'accepted' as const,
        transaction: {
          transactionId: txId,
          operationId: String(txRow['operation_id']),
          currency: String(txRow['currency']),
          description: String(txRow['description']),
          status: String(txRow['status']),
          postedAt: toIso(txRow['posted_at']),
        },
      };
    });

    return reply.status(outcome.status === 'duplicate' ? 200 : 201).send(outcome);
  });
}
