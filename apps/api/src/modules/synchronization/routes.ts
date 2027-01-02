import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  DEFAULT_PROTOCOL_LIMITS,
  PROTOCOL_VERSION,
  checkpointAckV1Schema,
  computeOperationFingerprint,
  parseScopedCursor,
  pullRequestV1Schema,
  pushRequestV1Schema,
  snapshotBootstrapRequestV1Schema,
  type OperationAcknowledgement,
  type PullResponseV1,
  type PushResponseV1,
  type ResyncRequired,
  type SnapshotBootstrapResponseV1,
} from '@synclab/protocol';

const receiptLookupSchema = z
  .object({
    workspaceId: z.string().uuid(),
    projectId: z.string().uuid(),
    operationIds: z.array(z.string().uuid()).min(1).max(100),
  })
  .strict();
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';
import type { SyncPushService } from './service.js';

export interface SyncRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly syncPushService: SyncPushService | null;
}

/**
 * Thin, authenticated Fastify Push Synchronization Gateway (`PUSH-002`, `PUSH-012`, `PUSH-030`).
 * Never trusts client-provided actor/role claims. Returns 404 to conceal non-member workspaces.
 */
export function registerSyncRoutes(app: FastifyInstance, deps: SyncRouteDependencies): void {
  const guard = { preHandler: [deps.authenticate] };

  app.post('/v1/sync/push', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    if (!deps.governanceRepository || !deps.syncPushService) {
      throw new AppError(
        503,
        'SYNC_UNAVAILABLE',
        'Authoritative push synchronization storage is not configured.',
      );
    }

    const raw = request.body as Record<string, unknown> | null;
    if (
      typeof raw === 'object' &&
      raw !== null &&
      typeof raw['protocolVersion'] === 'number' &&
      raw['protocolVersion'] !== PROTOCOL_VERSION
    ) {
      throw new AppError(
        400,
        'PROTOCOL_VERSION_UNSUPPORTED',
        `Unsupported protocol version: ${raw['protocolVersion']}.`,
      );
    }

    const parsed = pushRequestV1Schema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'INVALID_MESSAGE',
        parsed.error.issues[0]?.message ?? 'Invalid push batch request.',
      );
    }

    const req = parsed.data;
    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(
      token,
      req.workspaceId,
    );
    if (!workspace) {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }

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
      req.projectId,
    );
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'sync:push',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: workspace.id,
      workspaceType: workspace.type,
      workspaceStatus: workspace.status,
      workspaceRole: membership.role,
      membershipStatus: membership.status,
      projectStatus: project.status,
    });

    if (!(await deps.syncPushService.isActiveDevice(workspace.id, project.id, req.deviceId))) {
      throw new AppError(403, 'FORBIDDEN', 'An active project device is required.');
    }

    // A validated multi-operation upload can outlive the default idle socket budget.
    // Keep the original request/body deadlines and restore the socket on response completion.
    const socket = request.raw.socket;
    if (req.operations.length > 1 && typeof socket.setTimeout === 'function') {
      const previous = socket.timeout ?? 0;
      socket.setTimeout(60_000);
      reply.raw.once('finish', () => {
        if (!socket.destroyed) socket.setTimeout(previous);
      });
    }
    // Sequential processing inside bounded batch preserves causal offline dependency ordering.
    const started = performance.now();
    const results: OperationAcknowledgement[] = [];
    for (const op of req.operations) {
      if (reply.raw.destroyed || socket.destroyed) return;
      const fingerprint = await computeOperationFingerprint(op, DEFAULT_PROTOCOL_LIMITS);
      const dependsOnOperationId = req.operationDependencies?.[op.operationId];
      const ack = await deps.syncPushService.processOperation({
        actorId: auth.userId,
        envelope: op,
        fingerprint,
        ...(dependsOnOperationId !== undefined ? { dependsOnOperationId } : {}),
      });
      results.push(ack);
    }

    request.log.info(
      {
        event: 'sync.push.completed',
        requestId: request.id,
        batchId: req.batchId,
        workspaceId: workspace.id,
        projectId: project.id,
        deviceId: req.deviceId,
        operationCount: req.operations.length,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
      },
      'Processed push synchronization batch',
    );

    const responseBody: PushResponseV1 = {
      messageType: 'sync.push.response',
      protocolVersion: PROTOCOL_VERSION,
      requestId: req.requestId,
      batchId: req.batchId,
      results,
    };

    return reply.status(200).send(responseBody);
  });

  app.get<{
    Params: { workspaceId: string; projectId: string };
    Querystring: { limit?: string };
  }>('/v1/workspaces/:workspaceId/projects/:projectId/sync/receipts', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    if (!deps.governanceRepository || !deps.syncPushService) {
      throw new AppError(503, 'SYNC_UNAVAILABLE', 'Sync receipt storage is not configured.');
    }

    const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(
      token,
      request.params.workspaceId,
    );
    if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      ws.id,
      request.params.projectId,
    );
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'sync:inspect-receipt',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: ws.id,
      workspaceType: ws.type,
      workspaceStatus: ws.status,
      workspaceRole: member.role,
      membershipStatus: member.status,
      projectStatus: project.status,
    });

    const limit = request.query.limit ? Number(request.query.limit) : 50;
    const receipts = await deps.syncPushService.listReceipts(
      ws.id,
      project.id,
      Number.isFinite(limit) ? limit : 50,
    );
    return { receipts };
  });

  app.get<{
    Params: { workspaceId: string; projectId: string };
    Querystring: { afterSequence?: string; limit?: string };
  }>('/v1/workspaces/:workspaceId/projects/:projectId/sync/change-log', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    if (!deps.governanceRepository || !deps.syncPushService) {
      throw new AppError(503, 'SYNC_UNAVAILABLE', 'Sync change-log storage is not configured.');
    }

    const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(
      token,
      request.params.workspaceId,
    );
    if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      ws.id,
      request.params.projectId,
    );
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'sync:inspect-change-log',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: ws.id,
      workspaceType: ws.type,
      workspaceStatus: ws.status,
      workspaceRole: member.role,
      membershipStatus: member.status,
      projectStatus: project.status,
    });

    const limit = request.query.limit ? Number(request.query.limit) : 50;
    const entries = await deps.syncPushService.listChangeLog(
      ws.id,
      project.id,
      request.query.afterSequence ?? '0',
      Number.isFinite(limit) ? limit : 50,
    );
    return {
      entries,
      note: 'Read-only change log preparing Phase 12 incremental pull synchronization.',
    };
  });

  // Phase 12 — Incremental Pull Synchronization (`PULL-003`–`PULL-005`).
  app.post('/v1/sync/pull', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    if (!deps.governanceRepository || !deps.syncPushService) {
      throw new AppError(503, 'SYNC_UNAVAILABLE', 'Pull synchronization is not configured.');
    }

    const parsed = pullRequestV1Schema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'INVALID_MESSAGE',
        parsed.error.issues[0]?.message ?? 'Invalid pull request.',
      );
    }

    const req = parsed.data;
    const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, req.workspaceId);
    if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      ws.id,
      req.projectId,
    );
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'sync:pull',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: ws.id,
      workspaceType: ws.type,
      workspaceStatus: ws.status,
      workspaceRole: member.role,
      membershipStatus: member.status,
      projectStatus: project.status,
    });

    if (!(await deps.syncPushService.isActiveDevice(ws.id, project.id, req.deviceId))) {
      throw new AppError(403, 'FORBIDDEN', 'An active project device is required.');
    }

    let afterSequence = 0n;
    if (req.cursor !== null) {
      const parsedCursor = parseScopedCursor(req.cursor);
      if (
        !parsedCursor ||
        parsedCursor.workspaceId !== ws.id ||
        parsedCursor.projectId !== project.id
      ) {
        const resync: ResyncRequired = {
          messageType: 'sync.resync.required',
          protocolVersion: PROTOCOL_VERSION,
          requestId: req.requestId,
          streamId: req.streamId,
          reason: 'CHECKPOINT_INVALID',
          message: 'Cursor does not belong to the authorized workspace/project scope.',
        };
        return reply.status(409).send(resync);
      }
      afterSequence = parsedCursor.sequence;
    }

    const pullRes = await deps.syncPushService.pullChanges(
      ws.id,
      project.id,
      afterSequence,
      req.limit,
    );
    if (pullRes.status === 'resync_required') {
      const resync: ResyncRequired = {
        messageType: 'sync.resync.required',
        protocolVersion: PROTOCOL_VERSION,
        requestId: req.requestId,
        streamId: req.streamId,
        reason: pullRes.reason ?? 'CURSOR_EXPIRED',
        message:
          pullRes.reason === 'CURSOR_EXPIRED'
            ? 'Cursor is older than retained change history; snapshot bootstrap required.'
            : 'Cursor is ahead of authoritative history; recovery required.',
      };
      return reply.status(410).send(resync);
    }

    const body: PullResponseV1 = {
      messageType: 'sync.pull.response',
      protocolVersion: PROTOCOL_VERSION,
      requestId: req.requestId,
      streamId: req.streamId,
      changes: [...pullRes.changes],
      nextCursor: pullRes.nextCursor,
      hasMore: pullRes.hasMore,
    };
    return reply.status(200).send(body);
  });

  // Phase 12 — Consistent Snapshot Bootstrap (`PULL-014`).
  app.post('/v1/sync/bootstrap', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    if (!deps.governanceRepository || !deps.syncPushService) {
      throw new AppError(503, 'SYNC_UNAVAILABLE', 'Snapshot bootstrap is not configured.');
    }

    const parsed = snapshotBootstrapRequestV1Schema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'INVALID_MESSAGE',
        parsed.error.issues[0]?.message ?? 'Invalid snapshot bootstrap request.',
      );
    }

    const req = parsed.data;
    const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, req.workspaceId);
    if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      ws.id,
      req.projectId,
    );
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'sync:bootstrap',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: ws.id,
      workspaceType: ws.type,
      workspaceStatus: ws.status,
      workspaceRole: member.role,
      membershipStatus: member.status,
      projectStatus: project.status,
    });

    if (!(await deps.syncPushService.isActiveDevice(ws.id, project.id, req.deviceId))) {
      throw new AppError(403, 'FORBIDDEN', 'An active project device is required.');
    }

    const page = await deps.syncPushService.readSnapshotPage(
      ws.id,
      project.id,
      req.streamId,
      auth.userId,
      req.snapshotId,
      req.afterRecordId,
      req.limit,
    );

    if (!page) throw new AppError(409, 'SNAPSHOT_INVALIDATED', 'Restart snapshot recovery.');
    const body: SnapshotBootstrapResponseV1 = {
      messageType: 'sync.snapshot.response',
      protocolVersion: PROTOCOL_VERSION,
      requestId: req.requestId,
      manifest: page.manifest,
      records: [...page.records],
      nextAfterRecordId: page.nextAfterRecordId,
      hasMore: page.hasMore,
    };
    return reply.status(200).send(body);
  });

  // Phase 12 — Durable Client Checkpoint Reporting (monotonic, post-local-commit).
  app.post('/v1/sync/checkpoint', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    if (!deps.governanceRepository || !deps.syncPushService) {
      throw new AppError(503, 'SYNC_UNAVAILABLE', 'Checkpoint reporting is not configured.');
    }

    const parsed = checkpointAckV1Schema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'INVALID_CHECKPOINT', 'Invalid checkpoint acknowledgement.');
    }

    const req = parsed.data;
    const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, req.workspaceId);
    if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      ws.id,
      req.projectId,
    );
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'sync:pull',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: ws.id,
      workspaceType: ws.type,
      workspaceStatus: ws.status,
      workspaceRole: member.role,
      membershipStatus: member.status,
      projectStatus: project.status,
    });

    if (!(await deps.syncPushService.isActiveDevice(ws.id, project.id, req.deviceId))) {
      throw new AppError(403, 'FORBIDDEN', 'An active project device is required.');
    }

    const parsedCursor = parseScopedCursor(req.appliedCursor);
    if (
      !parsedCursor ||
      parsedCursor.workspaceId !== ws.id ||
      parsedCursor.projectId !== project.id
    ) {
      throw new AppError(400, 'INVALID_CHECKPOINT', 'Checkpoint cursor scope mismatch.');
    }

    await deps.syncPushService.acknowledgeCheckpoint(
      ws.id,
      project.id,
      req.deviceId,
      req.streamId,
      parsedCursor.sequence,
    );

    return reply.status(200).send({ ok: true, appliedCursor: req.appliedCursor });
  });

  // Phase 13 — Authorized bounded receipt lookup (`IDEM-007`, `IDEM-013`).
  app.post('/v1/sync/receipts/lookup', guard, async (request, reply) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    if (!deps.governanceRepository || !deps.syncPushService) {
      throw new AppError(503, 'SYNC_UNAVAILABLE', 'Receipt lookup is not configured.');
    }

    const parsed = receiptLookupSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'INVALID_MESSAGE', 'Invalid receipt lookup request.');
    }
    const { workspaceId, projectId, operationIds } = parsed.data;

    const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, workspaceId);
    if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const project = await deps.governanceRepository.getProjectByIdOrSlug(token, ws.id, projectId);
    if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action: 'sync:inspect-receipt',
      resourceType: 'sync',
      resourceId: project.id,
      workspaceId: ws.id,
      workspaceType: ws.type,
      workspaceStatus: ws.status,
      workspaceRole: member.role,
      membershipStatus: member.status,
      projectStatus: project.status,
    });

    const allReceipts = await deps.syncPushService.listReceipts(ws.id, project.id, 200);
    const byOp = new Map(allReceipts.map((r) => [r.operationId, r]));

    // Missing receipt MUST NOT be interpreted as proof the operation never ran (IDEM-013).
    const results = operationIds.map((operationId) => {
      const r = byOp.get(operationId);
      if (!r) {
        return {
          operationId,
          status: 'not_found_uncertain' as const,
          note: 'No active receipt found; verify retention boundaries before retrying.',
        };
      }
      return {
        operationId,
        status: r.outcome,
        receiptId: r.id,
        fingerprintVersion: 'jcs-sha256-v1' as const,
        operationFingerprint: r.operationFingerprint,
        resultingRevision: r.resultingRevision,
        changeLogSequence: r.changeLogSequence,
        committedAt: r.committedAt,
      };
    });

    return reply.status(200).send({ results });
  });

  // Phase 13 — Authorized retention dry-run (never deletes production receipts automatically).
  app.post<{ Params: { workspaceId: string; projectId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/sync/retention/dry-run',
    guard,
    async (request, reply) => {
      const auth = getAuthContext(request);
      const token = getVerifiedBearerToken(request);
      if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
      if (!deps.governanceRepository || !deps.syncPushService) {
        throw new AppError(503, 'SYNC_UNAVAILABLE', 'Retention storage is not configured.');
      }

      const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(
        token,
        request.params.workspaceId,
      );
      if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
      const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
      if (!member || member.status !== 'active') {
        throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
      }
      const project = await deps.governanceRepository.getProjectByIdOrSlug(
        token,
        ws.id,
        request.params.projectId,
      );
      if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

      deps.authorization.assertAllowed(request.id, {
        actorId: auth.userId,
        accessMode: 'authenticated',
        action: 'sync:manage-retention',
        resourceType: 'sync',
        resourceId: project.id,
        workspaceId: ws.id,
        workspaceType: ws.type,
        workspaceStatus: ws.status,
        workspaceRole: member.role,
        membershipStatus: member.status,
        projectStatus: project.status,
      });

      const receipts = await deps.syncPushService.listReceipts(ws.id, project.id, 200);
      return reply.status(200).send({
        evaluatedAt: new Date().toISOString(),
        totalReceipts: receipts.length,
        autoCleanupEnabled: false,
        preserveIdentityTombstones: true,
        retentionDays: 90,
        dryRunOnly: true,
      });
    },
  );
}
