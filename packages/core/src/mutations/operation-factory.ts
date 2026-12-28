import {
  DEFAULT_PROTOCOL_LIMITS,
  PROTOCOL_VERSION,
  canonicalizeJson,
  computeOperationFingerprint,
  operationEnvelopeV1Schema,
  type OperationEnvelopeV1,
} from '@synclab/protocol';
import type { LocalRecord } from '@synclab/storage-contracts';
import type { MutationCommand, MutationContext } from './types.js';

export interface BuiltOperation {
  readonly envelope: OperationEnvelopeV1;
  readonly canonicalEnvelope: string;
  readonly fingerprint: string;
}

/**
 * Builds an immutable, canonicalized, SHA-256-fingerprinted protocol v1 operation envelope
 * reusing `@synclab/protocol` directly (MUT-016).
 *
 * Uses last known authoritative `serverRevision` as `baseRevision` (`null` for creates
 * or unsynchronized local records) — never invents server revisions from local counts (MUT-007).
 */
export async function buildImmutableOperation(
  context: MutationContext,
  command: MutationCommand,
  existingRecord: LocalRecord | null,
  createdAt: string,
): Promise<BuiltOperation> {
  const baseRevision =
    command.type === 'create'
      ? null
      : existingRecord && existingRecord.serverRevision > 0
        ? String(existingRecord.serverRevision)
        : '0';

  const operation =
    command.type === 'delete'
      ? { type: 'delete' as const }
      : command.type === 'create'
        ? { type: 'create' as const, payload: command.payload }
        : { type: 'update' as const, payload: command.payload };

  const envelope = operationEnvelopeV1Schema.parse({
    protocolVersion: PROTOCOL_VERSION,
    operationId: command.operationId,
    workspaceId: context.workspaceId,
    projectId: context.projectId,
    deviceId: context.deviceId,
    collectionId: command.collectionId,
    recordId: command.recordId,
    operation,
    baseRevision,
    schemaVersion: command.schemaVersion,
    createdAt,
  });

  const canonicalEnvelope = canonicalizeJson(envelope, DEFAULT_PROTOCOL_LIMITS);
  const fingerprint = await computeOperationFingerprint(envelope, DEFAULT_PROTOCOL_LIMITS);

  return { envelope, canonicalEnvelope, fingerprint };
}
