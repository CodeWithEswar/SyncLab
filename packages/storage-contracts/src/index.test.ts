import { describe, expect, it } from 'vitest';
import {
  STORAGE_LIMITS,
  StorageError,
  LocalStorageError,
  WORKER_PROTOCOL_VERSION,
  boundedJsonObjectSchema,
  createCollectionSchema,
  decodeChangeCursor,
  deriveDatabaseId,
  encodeChangeCursor,
  workerRequestSchema,
} from './index.js';

const WS_A = '00000000-0000-4000-8000-0000000000a1';
const PROJ_A = '00000000-0000-4000-8000-0000000000b1';
const PROJ_B = '00000000-0000-4000-8000-0000000000b2';

describe('@synclab/storage-contracts', () => {
  it('encodes and decodes project-scoped change cursors safely', () => {
    const encoded = encodeChangeCursor({ workspaceId: WS_A, projectId: PROJ_A, sequence: '42' });
    expect(decodeChangeCursor(encoded, WS_A, PROJ_A)).toEqual({
      workspaceId: WS_A,
      projectId: PROJ_A,
      sequence: '42',
    });

    // Rejects cross-project cursor reuse
    expect(() => decodeChangeCursor(encoded, WS_A, PROJ_B)).toThrow(StorageError);
    // Rejects malformed / timestamp-like cursors
    expect(() => decodeChangeCursor('2026-12-28T00:00:00Z', WS_A, PROJ_A)).toThrow(StorageError);
    expect(() =>
      encodeChangeCursor({ workspaceId: WS_A, projectId: PROJ_A, sequence: '-1' }),
    ).toThrow(StorageError);
  });

  it('enforces bounded JSON payloads matching PostgreSQL CHECK constraints', () => {
    const schema = boundedJsonObjectSchema(STORAGE_LIMITS.maxMetadataBytes);
    expect(schema.safeParse({ key: 'value' }).success).toBe(true);
    expect(
      schema.safeParse({ blob: 'a'.repeat(STORAGE_LIMITS.maxMetadataBytes + 50) }).success,
    ).toBe(false);
  });

  it('validates collection creation payloads strictly', () => {
    const valid = createCollectionSchema.safeParse({
      name: 'Orders',
      slug: 'orders-v1',
      conflictStrategy: 'last_write_wins',
    });
    expect(valid.success).toBe(true);

    const unknownField = createCollectionSchema.safeParse({
      name: 'Orders',
      slug: 'orders-v1',
      workspaceId: WS_A, // mass assignment rejected by .strict()
    });
    expect(unknownField.success).toBe(false);
  });

  it('marks serialization and deadlock errors as retryable by default', () => {
    expect(new StorageError('SERIALIZATION_FAILURE', 'retry').retryable).toBe(true);
    expect(new StorageError('DEADLOCK_DETECTED', 'retry').retryable).toBe(true);
    expect(new StorageError('UNIQUE_CONFLICT', 'dup').retryable).toBe(false);
    expect(new StorageError('FOREIGN_KEY_VIOLATION', 'fk').retryable).toBe(false);
  });

  it('derives collision-resistant, path-safe database IDs isolated by guest and scope', () => {
    const base = {
      accountId: 'user_123',
      workspaceId: 'ws_1',
      projectId: 'proj_1',
      deviceId: 'dev_1',
      isGuest: false,
    };
    const a = deriveDatabaseId(base);
    const b = deriveDatabaseId({ ...base, deviceId: 'dev_2' });
    const guest = deriveDatabaseId({ ...base, isGuest: true });

    expect(a).toMatch(/^synclab-acct-[a-f0-9]{16}$/);
    expect(a).not.toBe(b);
    expect(guest).toMatch(/^synclab-guest-[a-f0-9]{16}$/);
    expect(guest).not.toBe(a);
    expect(() => deriveDatabaseId({ ...base, accountId: '../evil' })).toThrow();
    expect(() => deriveDatabaseId({ ...base, accountId: 'user@example.com' })).toThrow();
  });

  it('classifies worker timeout as outcome-unknown and rejects arbitrary SQL actions', () => {
    expect(new LocalStorageError('WORKER_REQUEST_TIMEOUT', 'timed out').disposition).toBe(
      'outcome-unknown',
    );
    expect(
      workerRequestSchema.safeParse({
        requestId: 'req-1',
        protocolVersion: WORKER_PROTOCOL_VERSION,
        databaseId: 'synclab-acct-0123456789abcdef',
        action: 'executeRawSql',
        payload: { sql: 'DROP TABLE local_records' },
      }).success,
    ).toBe(false);
  });
});
