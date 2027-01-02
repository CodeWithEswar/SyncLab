import type { FastifyInstance } from 'fastify';
import { CrdtTypeRegistry } from '@synclab/core';
import {
  CAPABILITY_REGISTRY,
  DEFAULT_PROTOCOL_LIMITS,
  IMPLEMENTED_SERVER_CAPABILITIES,
  PLANNED_SERVER_CAPABILITIES,
  PROTOCOL_COMPATIBILITY_MATRIX,
  PROTOCOL_VERSION,
  ProtocolError,
  SUPPORTED_PROTOCOL_VERSIONS,
  compressPayloadJson,
  computeJsonSha256,
  computeOperationFingerprint,
  crdtMergeRequestV1Schema,
  decompressPayloadJson,
  handshakeRequestSchema,
  negotiateProtocolVersion,
  operationEnvelopeV1Schema,
  validateProtocolMessage,
} from '@synclab/protocol';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { GovernanceRepository } from '../workspaces/types.js';

export interface ProtocolRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly governanceRepository: GovernanceRepository | null;
}

/**
 * Versioned protocol negotiation & validation gateway (PRO-004, PRO-024, PRO-026).
 * Validation endpoints NEVER mutate database records or emit applied/duplicate acks.
 */
export function registerProtocolRoutes(
  app: FastifyInstance,
  deps: ProtocolRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  app.get('/v1/protocol/capabilities', async () => ({
    protocolVersion: PROTOCOL_VERSION,
    supportedVersions: SUPPORTED_PROTOCOL_VERSIONS,
    implementedCapabilities: IMPLEMENTED_SERVER_CAPABILITIES,
    plannedCapabilities: PLANNED_SERVER_CAPABILITIES,
    registry: CAPABILITY_REGISTRY,
    compatibility: PROTOCOL_COMPATIBILITY_MATRIX,
    limits: DEFAULT_PROTOCOL_LIMITS,
  }));

  app.post('/v1/protocol/handshake', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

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

    const parsed = handshakeRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'INVALID_MESSAGE', 'Invalid handshake request.');
    }

    const selected = negotiateProtocolVersion(parsed.data.supportedVersions);
    if (selected === null) {
      throw new AppError(
        400,
        'PROTOCOL_VERSION_UNSUPPORTED',
        'No mutually supported protocol version exists.',
      );
    }

    // Verify workspace membership if workspaceId is supplied (conceal non-member existence with 404).
    if (parsed.data.workspaceId && deps.governanceRepository) {
      const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(
        token,
        parsed.data.workspaceId,
      );
      if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
      const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
      if (!member || member.status !== 'active') {
        throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
      }
    }

    return {
      messageType: 'handshake.response' as const,
      protocolVersion: PROTOCOL_VERSION,
      requestId: parsed.data.requestId,
      selectedVersion: selected,
      capabilities: IMPLEMENTED_SERVER_CAPABILITIES,
      limits: DEFAULT_PROTOCOL_LIMITS,
      serverTime: new Date().toISOString(),
    };
  });

  app.post('/v1/protocol/validate', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const result = validateProtocolMessage(request.body, DEFAULT_PROTOCOL_LIMITS);
    if (!result.valid) {
      return {
        ...result,
        authorized: null,
        executed: false,
        note: 'Validation only. No database mutations occurred.',
      };
    }

    // Check workspace membership when message declares a workspaceId (PRO-006, PRO-024).
    let authorized: boolean | null = null;
    const obj = result.data as Record<string, unknown>;
    const workspaceId = typeof obj['workspaceId'] === 'string' ? obj['workspaceId'] : null;
    if (workspaceId && deps.governanceRepository) {
      const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, workspaceId);
      if (!ws) {
        authorized = false;
      } else {
        const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
        authorized = Boolean(member && member.status === 'active');
      }
    }

    let fingerprint: string | null = null;
    if (result.messageType === 'operation.envelope') {
      const op = operationEnvelopeV1Schema.safeParse(result.data);
      if (op.success) {
        fingerprint = await computeOperationFingerprint(op.data, DEFAULT_PROTOCOL_LIMITS);
      }
    }

    return {
      valid: true,
      messageType: result.messageType,
      protocolVersion: result.protocolVersion,
      encodedBytes: result.encodedBytes,
      durationMs: result.durationMs,
      fingerprint,
      authorized,
      executed: false,
      note: 'Validation only. Schema validity does not execute or commit mutations.',
    };
  });

  app.post('/v1/protocol/compress', guard, async (request) => {
    const auth = getAuthContext(request);
    if (!auth) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    try {
      return await compressPayloadJson(request.body, {
        maxInputBytes: DEFAULT_PROTOCOL_LIMITS.maxRequestBytes,
      });
    } catch (err) {
      if (err instanceof ProtocolError) {
        const status = err.code === 'PAYLOAD_LIMIT_EXCEEDED' ? 413 : 400;
        throw new AppError(status, err.code, err.message);
      }
      throw err;
    }
  });

  app.post('/v1/protocol/decompress', guard, async (request) => {
    const auth = getAuthContext(request);
    if (!auth) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    try {
      return await decompressPayloadJson(request.body, {
        maxDecompressedBytes: DEFAULT_PROTOCOL_LIMITS.maxRequestBytes,
      });
    } catch (err) {
      if (err instanceof ProtocolError) {
        const status = err.code === 'PAYLOAD_LIMIT_EXCEEDED' ? 413 : 400;
        throw new AppError(status, err.code, err.message);
      }
      throw err;
    }
  });

  const crdtRegistry = new CrdtTypeRegistry();
  function toJsonSafe(input: unknown): unknown {
    if (typeof input === 'bigint') return input.toString();
    if (Array.isArray(input)) return input.map(toJsonSafe);
    if (typeof input === 'object' && input !== null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
        out[k] = toJsonSafe(v);
      }
      return out;
    }
    return input;
  }

  app.post('/v1/protocol/crdt/merge', guard, async (request) => {
    const auth = getAuthContext(request);
    const token = getVerifiedBearerToken(request);
    if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');

    const parsed = crdtMergeRequestV1Schema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'INVALID_MESSAGE',
        parsed.error.issues[0]?.message ?? 'Invalid CRDT merge request.',
      );
    }

    const req = parsed.data;
    if (deps.governanceRepository) {
      const ws = await deps.governanceRepository.getWorkspaceByIdOrSlug(token, req.workspaceId);
      if (!ws) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
      const member = await deps.governanceRepository.getMembership(token, ws.id, auth.userId);
      if (!member || member.status !== 'active') {
        throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
      }
    }

    const crdt = crdtRegistry.get(req.crdtType, req.crdtVersion);
    if (!crdt) {
      throw new AppError(
        400,
        'INVALID_OPERATION',
        `Unsupported CRDT type or version: ${req.crdtType}@${req.crdtVersion}.`,
      );
    }

    let mergedRaw: unknown;
    try {
      const localState = crdt.validate(req.localState);
      const remoteState = crdt.validate(req.remoteState);
      mergedRaw = crdt.validate(crdt.merge(localState, remoteState));
      if (Buffer.byteLength(JSON.stringify(mergedRaw)) > 65536)
        throw new Error('CRDT state exceeds bounds.');
    } catch {
      throw new AppError(400, 'INVALID_PAYLOAD', 'Invalid, incompatible or oversized CRDT state.');
    }

    const mergedState = toJsonSafe(mergedRaw);
    const projectedValue = toJsonSafe(crdt.value(mergedRaw));
    const { sha256 } = await computeJsonSha256(mergedState, DEFAULT_PROTOCOL_LIMITS);

    return {
      messageType: 'sync.crdt.merge.result' as const,
      protocolVersion: PROTOCOL_VERSION,
      requestId: req.requestId,
      crdtType: req.crdtType,
      crdtVersion: req.crdtVersion,
      mergedState,
      value: projectedValue,
      digestSha256: sha256,
      executed: false,
      note: 'Deterministic CRDT semilattice merge computed server-side via @synclab/algorithms.',
    };
  });
}
