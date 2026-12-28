import { DEFAULT_PROTOCOL_LIMITS, type ProtocolLimits } from './limits.js';
import type { OperationEnvelopeV1 } from './schemas.js';
import { canonicalizeJson } from './serialization.js';

/**
 * Immutable operation fields included in SHA-256 fingerprint computation.
 * Excludes volatile transport metadata (`requestId`, `batchId`, retry attempts,
 * `createdAt`, auth tokens, trace context).
 */
export const FINGERPRINT_INCLUDED_FIELDS = [
  'protocolVersion',
  'operationId',
  'workspaceId',
  'projectId',
  'deviceId',
  'collectionId',
  'recordId',
  'operation',
  'baseRevision',
  'schemaVersion',
] as const;

export const FINGERPRINT_EXCLUDED_FIELDS = [
  'requestId',
  'batchId',
  'retryAttempt',
  'createdAt',
  'authorizationToken',
  'traceContext',
] as const;

export function buildCanonicalOperationFingerprintInput(
  envelope: OperationEnvelopeV1,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): string {
  const immutableView = {
    baseRevision: envelope.baseRevision,
    collectionId: envelope.collectionId,
    deviceId: envelope.deviceId,
    operation: envelope.operation,
    operationId: envelope.operationId,
    projectId: envelope.projectId,
    protocolVersion: envelope.protocolVersion,
    recordId: envelope.recordId,
    schemaVersion: envelope.schemaVersion,
    workspaceId: envelope.workspaceId,
  };
  return canonicalizeJson(immutableView, limits);
}

/**
 * Computes a deterministic lowercase hex SHA-256 fingerprint via standard Web Crypto.
 * Identical across Node.js 22+/24 and all modern browsers.
 *
 * NOTE: A fingerprint is NOT a digital signature or proof of authorization.
 */
export async function computeOperationFingerprint(
  envelope: OperationEnvelopeV1,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): Promise<string> {
  const canonical = buildCanonicalOperationFingerprintInput(envelope, limits);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeJsonSha256(
  value: unknown,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): Promise<{ readonly canonical: string; readonly sha256: string }> {
  const canonical = canonicalizeJson(value, limits);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { canonical, sha256 };
}
