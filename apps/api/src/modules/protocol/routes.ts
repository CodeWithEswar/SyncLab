import type { FastifyInstance } from 'fastify';
import {
  CAPABILITY_REGISTRY,
  DEFAULT_PROTOCOL_LIMITS,
  IMPLEMENTED_SERVER_CAPABILITIES,
  PLANNED_SERVER_CAPABILITIES,
  PROTOCOL_COMPATIBILITY_MATRIX,
  PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
  computeOperationFingerprint,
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
}
