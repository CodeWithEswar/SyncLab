import { z } from 'zod';
import { isValidSlug } from '@synclab/permissions';

/** Byte-size limits enforced symmetrically with PostgreSQL & SQLite CHECK constraints (DB-021). */
export const STORAGE_LIMITS = {
  maxMetadataBytes: 16_384,
  maxSchemaBytes: 32_768,
  maxPayloadBytes: 65_536,
  maxConfigBytes: 32_768,
  maxMetricsBytes: 32_768,
  maxPageSize: 200,
  defaultPageSize: 50,
} as const;

export type ConflictStrategy = 'last_write_wins' | 'manual' | 'server_wins' | 'reject';
export type JsonObject = Readonly<Record<string, unknown>>;

export function measureUtf8Bytes(value: unknown): number {
  const serialized = JSON.stringify(value) ?? '';
  return new TextEncoder().encode(serialized).byteLength;
}

export function boundedJsonObjectSchema(maxBytes: number) {
  return z.record(z.string(), z.unknown()).refine((value) => measureUtf8Bytes(value) <= maxBytes, {
    message: `JSON object exceeds maximum allowed size (${maxBytes} bytes).`,
  });
}

export const slugSchema = z.string().trim().toLowerCase().min(1).max(64).refine(isValidSlug, {
  message: 'Use lowercase letters, numbers, and internal hyphens only.',
});
