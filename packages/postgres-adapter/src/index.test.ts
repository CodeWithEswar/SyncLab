import { describe, expect, it, vi } from 'vitest';
import type { OperationEnvelopeV1 } from '@synclab/protocol';
import { StorageError } from '@synclab/storage-contracts';
import { validatePostgresConfig } from './config.js';
import { mapPostgresError } from './errors.js';
import { PostgresCollectionRepository } from './repositories/collection-repository.js';
import { PostgresPushProcessor } from './repositories/push-processor.js';
import type { PostgresClientManager } from './client.js';
import {
  nextProjectChangeSequence,
  withRetryableTransaction,
  withTransaction,
  type DbExecutor,
  type QueryResultLike,
  type TransactionClient,
  type TransactionConnector,
} from './transactions.js';

function createMockConnector(handler: (sql: string, values?: readonly unknown[]) => unknown) {
  const executed: string[] = [];
  const released: boolean[] = [];

  const query: DbExecutor['query'] = async <T = Record<string, unknown>>(
    sql: string,
    values?: readonly unknown[],
  ): Promise<QueryResultLike<T>> => {
    executed.push(sql);
    return handler(sql, values) as QueryResultLike<T>;
  };

  const client: TransactionClient = {
    query,
    release: vi.fn((err?: Error | boolean) => {
      released.push(Boolean(err));
    }),
  };

  const connector: TransactionConnector = {
    connect: vi.fn(async () => client),
  };

  return { connector, client, executed, released };
}

describe('@synclab/postgres-adapter (unit & mocked transaction connector)', () => {
  it('validates connection URLs and rejects insecure non-postgres schemes', () => {
    expect(
      validatePostgresConfig({ connectionString: 'postgresql://user:pass@localhost:5432/synclab' })
        .ssl,
    ).toBe(true);
    expect(() => validatePostgresConfig({ connectionString: 'http://localhost:5432' })).toThrow();
  });

  it('maps PostgreSQL SQLSTATE codes safely without leaking raw SQL', () => {
    expect(mapPostgresError({ code: '23505', message: 'dup key detail secret' }).code).toBe(
      'UNIQUE_CONFLICT',
    );
    expect(mapPostgresError({ code: '23503' }).code).toBe('FOREIGN_KEY_VIOLATION');
    expect(mapPostgresError({ code: '23514' }).code).toBe('CONSTRAINT_VIOLATION');
    expect(mapPostgresError({ code: '40001' }).retryable).toBe(true);
    expect(mapPostgresError({ code: '40P01' }).retryable).toBe(true);
    expect(mapPostgresError({ code: '42501' }).code).toBe('AUTHORIZATION_DENIED');
    expect(mapPostgresError({ code: '57014' }).code).toBe('QUERY_TIMEOUT');
    expect(mapPostgresError({ code: '08006' }).code).toBe('CONNECTION_UNAVAILABLE');
    expect(mapPostgresError({ code: '42P01' }).code).toBe('SCHEMA_INCOMPATIBLE');
    expect(mapPostgresError({ code: 'P0002' }).code).toBe('RESOURCE_NOT_FOUND');

    const unknown = mapPostgresError(new Error('SELECT * FROM secret_table'));
    expect(unknown.code).toBe('UNKNOWN_DATABASE_ERROR');
    expect(unknown.message).not.toContain('secret_table');
  });

  it('commits cleanly and releases client on success', async () => {
    const { connector, executed, released } = createMockConnector((sql) => {
      if (sql.includes('next_project_change_sequence')) {
        return { rows: [{ seq: '7' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    const seq = await withTransaction(
      connector,
      { isolation: 'read committed', statementTimeoutMs: 2500 },
      async (tx) =>
        nextProjectChangeSequence(
          tx,
          '00000000-0000-4000-8000-0000000000a1',
          '00000000-0000-4000-8000-0000000000b1',
        ),
    );

    expect(seq).toBe('7');
    expect(executed[0]).toBe('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');
    expect(executed[1]).toBe("SET LOCAL statement_timeout = '2500ms'");
    expect(executed[executed.length - 1]).toBe('COMMIT');
    expect(released).toEqual([false]);
  });

  it('rolls back and releases client on error', async () => {
    const { connector, executed, released } = createMockConnector((sql) => {
      if (sql === 'SELECT 1') throw { code: '23505' };
      return { rows: [], rowCount: 0 };
    });

    await expect(
      withTransaction(connector, {}, async (tx) => tx.query('SELECT 1')),
    ).rejects.toMatchObject({ code: 'UNIQUE_CONFLICT' });

    expect(executed).toContain('ROLLBACK');
    expect(released).toEqual([false]);
  });

  it('rejects change-log cursor allocation outside an active transaction', async () => {
    const nonTx = { query: vi.fn() };
    await expect(
      nextProjectChangeSequence(
        nonTx,
        '00000000-0000-4000-8000-0000000000a1',
        '00000000-0000-4000-8000-0000000000b1',
      ),
    ).rejects.toThrow(StorageError);
  });

  it('retries only serialization/deadlock failures with bounded attempts', async () => {
    let attempts = 0;
    const { connector } = createMockConnector((sql) => {
      if (sql === 'DO WORK') {
        attempts += 1;
        if (attempts < 2) throw { code: '40001' };
      }
      return { rows: [{ ok: true }], rowCount: 1 };
    });

    const result = await withRetryableTransaction(
      connector,
      {},
      async (tx) => tx.query('DO WORK'),
      { maxAttempts: 3, baseDelayMs: 1, sleep: async () => undefined },
    );

    expect(attempts).toBe(2);
    expect(result.rows[0]?.['ok']).toBe(true);
  });

  it('passes parameterized values in PostgresCollectionRepository', async () => {
    const calls: (readonly unknown[] | undefined)[] = [];
    const db: DbExecutor = {
      query: async <T = Record<string, unknown>>(_sql: string, values?: readonly unknown[]) => {
        calls.push(values);
        return {
          rows: [
            {
              id: '00000000-0000-4000-8000-0000000000c1',
              workspace_id: '00000000-0000-4000-8000-0000000000a1',
              project_id: '00000000-0000-4000-8000-0000000000b1',
              name: 'Orders',
              slug: 'orders',
              description: null,
              schema_definition: {},
              schema_version: 1,
              conflict_strategy: 'last_write_wins',
              created_by: '00000000-0000-4000-8000-0000000000d1',
              created_at: '2026-12-28T00:00:00.000Z',
              updated_at: '2026-12-28T00:00:00.000Z',
              archived_at: null,
            },
          ] as unknown as readonly T[],
          rowCount: 1,
        };
      },
    };

    const repo = new PostgresCollectionRepository(db);
    const rows = await repo.listByProject(
      '00000000-0000-4000-8000-0000000000a1',
      '00000000-0000-4000-8000-0000000000b1',
      { includeArchived: false, limit: 25 },
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.slug).toBe('orders');
    expect(calls[0]).toEqual([
      '00000000-0000-4000-8000-0000000000a1',
      '00000000-0000-4000-8000-0000000000b1',
      25,
    ]);
  });

  it('atomically persists public.sync_operations alongside records, receipts, and change_log on create and RECORD_NOT_FOUND', async () => {
    const executed: { sql: string; values: readonly unknown[] | undefined }[] = [];
    const { connector } = createMockConnector((sql, values) => {
      executed.push({ sql, values });
      if (sql.includes('FROM public.operation_receipts')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM public.collections')) {
        return { rows: [{ id: '00000000-0000-4000-8000-0000000000c1', schema_version: 1 }], rowCount: 1 };
      }
      if (sql.includes('FROM public.devices')) {
        return { rows: [{ id: '00000000-0000-4000-8000-0000000000d1' }], rowCount: 1 };
      }
      if (sql.includes('FROM public.records')) return { rows: [], rowCount: 0 };
      if (sql.includes('next_project_change_sequence')) return { rows: [{ seq: '42' }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    });

    const processor = new PostgresPushProcessor({
      connect: connector.connect,
      query: async () => ({ rows: [], rowCount: 0 }),
    } as unknown as PostgresClientManager);

    const fp = 'a'.repeat(64);
    const ack = await processor.processOperation({
      actorId: '00000000-0000-4000-8000-0000000000f1',
      fingerprint: fp,
      envelope: {
        protocolVersion: 1,
        operationId: '00000000-0000-4000-8000-000000000e01',
        workspaceId: '00000000-0000-4000-8000-0000000000a1',
        projectId: '00000000-0000-4000-8000-0000000000b1',
        collectionId: '00000000-0000-4000-8000-0000000000c1',
        deviceId: '00000000-0000-4000-8000-0000000000d1',
        recordId: '00000000-0000-4000-8000-000000000a01',
        baseRevision: null,
        schemaVersion: 1,
        createdAt: '2027-01-01T00:00:00.000Z',
        operation: { type: 'create', payload: { title: 'Widget', qty: 2 } },
      } as unknown as OperationEnvelopeV1,
    });

    expect(ack.status).toBe('applied');
    const syncOpInsert = executed.find((q) => q.sql.includes('INSERT INTO public.sync_operations'));
    expect(syncOpInsert).toBeDefined();
    expect(syncOpInsert?.values?.[6]).toBe('create');
    expect(syncOpInsert?.values?.[11]).toBe('applied');
    expect(syncOpInsert?.values?.[12]).toBe('1');
    expect(executed[executed.length - 1]?.sql).toBe('COMMIT');

    // Update against nonexistent record records rejected sync_operation with RECORD_NOT_FOUND.
    executed.length = 0;
    const missingAck = await processor.processOperation({
      actorId: '00000000-0000-4000-8000-0000000000f1',
      fingerprint: fp,
      envelope: {
        protocolVersion: 1,
        operationId: '00000000-0000-4000-8000-000000000e02',
        workspaceId: '00000000-0000-4000-8000-0000000000a1',
        projectId: '00000000-0000-4000-8000-0000000000b1',
        collectionId: '00000000-0000-4000-8000-0000000000c1',
        deviceId: '00000000-0000-4000-8000-0000000000d1',
        recordId: '00000000-0000-4000-8000-000000000a99',
        baseRevision: '1',
        schemaVersion: 1,
        createdAt: '2027-01-01T00:01:00.000Z',
        operation: { type: 'update', payload: { title: 'Ghost' } },
      } as unknown as OperationEnvelopeV1,
    });

    expect(missingAck.status).toBe('rejected');
    const rejectedInsert = executed.find((q) => q.sql.includes('INSERT INTO public.sync_operations'));
    expect(rejectedInsert).toBeDefined();
    expect(rejectedInsert?.values?.[11]).toBe('rejected');
    expect(rejectedInsert?.values?.[14]).toBe('RECORD_NOT_FOUND');
  });
});
