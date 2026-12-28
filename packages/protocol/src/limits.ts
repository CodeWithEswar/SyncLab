/**
 * Centralized protocol safety limits (PRO-013).
 * Proposed defaults matching `apps/api`'s 1 MiB body limit — not capacity guarantees.
 */
export interface ProtocolLimits {
  readonly maxBatchOperations: number;
  readonly maxRequestBytes: number;
  readonly maxOperationBytes: number;
  readonly maxPayloadDepth: number;
  readonly maxObjectProperties: number;
  readonly maxArrayLength: number;
  readonly maxStringLength: number;
  readonly maxPullPageSize: number;
}

export const DEFAULT_PROTOCOL_LIMITS: ProtocolLimits = {
  maxBatchOperations: 100,
  maxRequestBytes: 1_048_576, // 1 MiB (matches Fastify bodyLimit)
  maxOperationBytes: 65_536, // 64 KiB (matches PG/SQLite payload caps)
  maxPayloadDepth: 20,
  maxObjectProperties: 256,
  maxArrayLength: 1_000,
  maxStringLength: 16_384,
  maxPullPageSize: 500,
};

const utf8Encoder = new TextEncoder();

/** Measures UTF-8 encoded byte length rather than JS UTF-16 code-unit length. */
export function measureEncodedBytes(value: unknown): number {
  if (typeof value === 'string') {
    return utf8Encoder.encode(value).byteLength;
  }
  const serialized = JSON.stringify(value) ?? '';
  return utf8Encoder.encode(serialized).byteLength;
}
