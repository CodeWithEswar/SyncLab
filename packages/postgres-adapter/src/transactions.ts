import { StorageError, type TransactionOptions } from '@synclab/storage-contracts';
import { mapPostgresError } from './errors.js';

export interface QueryResultLike<T = Record<string, unknown>> {
  readonly rows: readonly T[];
  readonly rowCount: number | null;
}

/**
 * Minimal parameterized query surface shared by pool and transaction-scoped clients.
 * Zero string interpolation allowed (DB-009).
 */
export interface DbExecutor {
  query<T = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResultLike<T>>;
}

export interface TransactionClient extends DbExecutor {
  release(err?: Error | boolean): void;
}

export interface TransactionConnector {
  connect(): Promise<TransactionClient>;
}

const ISOLATION_SQL: Readonly<Record<NonNullable<TransactionOptions['isolation']>, string>> = {
  'read committed': 'READ COMMITTED',
  'repeatable read': 'REPEATABLE READ',
  serializable: 'SERIALIZABLE',
};

const IN_TRANSACTION_FLAG = Symbol('synclab.inTransaction');

export interface ScopedTransactionExecutor extends DbExecutor {
  readonly [IN_TRANSACTION_FLAG]: true;
}

export function isTransactionExecutor(executor: DbExecutor): executor is ScopedTransactionExecutor {
  return IN_TRANSACTION_FLAG in executor;
}

/**
 * Executes `fn` inside a single atomic PostgreSQL transaction.
 * Guarantees ROLLBACK on failure and client release in `finally`.
 *
 * Separate Supabase HTTP requests are NOT transactional; multi-step mutations
 * MUST execute inside this wrapper or a locked PostgreSQL RPC.
 */
export async function withTransaction<T>(
  connector: TransactionConnector,
  options: TransactionOptions,
  fn: (tx: ScopedTransactionExecutor) => Promise<T>,
): Promise<T> {
  let client: TransactionClient;
  try {
    client = await connector.connect();
  } catch (error) {
    throw mapPostgresError(error);
  }

  let released = false;
  let broken = false;

  try {
    const isolation = options.isolation ?? 'read committed';
    const mode = options.readOnly ? 'READ ONLY' : 'READ WRITE';
    await client.query(`BEGIN ISOLATION LEVEL ${ISOLATION_SQL[isolation]} ${mode}`);

    if (options.statementTimeoutMs !== undefined) {
      const safeMs = Math.max(100, Math.min(60_000, Math.trunc(options.statementTimeoutMs)));
      await client.query(`SET LOCAL statement_timeout = '${safeMs}ms'`);
    }

    const scopedTx: ScopedTransactionExecutor = {
      [IN_TRANSACTION_FLAG]: true,
      query: async <R = Record<string, unknown>>(text: string, values?: readonly unknown[]) => {
        try {
          return await client.query<R>(text, values);
        } catch (err) {
          throw mapPostgresError(err);
        }
      },
    };

    const result = await fn(scopedTx);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    const mapped = mapPostgresError(error);
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    throw mapped;
  } finally {
    if (!released) {
      released = true;
      client.release(broken);
    }
  }
}

export interface RetryOptions {
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

/**
 * Retries a transaction strictly on retryable PostgreSQL conflict codes
 * (`40001` serialization failure and `40P01` deadlock). Non-retryable errors
 * propagate immediately.
 */
export async function withRetryableTransaction<T>(
  connector: TransactionConnector,
  options: TransactionOptions,
  fn: (tx: ScopedTransactionExecutor) => Promise<T>,
  retry: RetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, Math.min(5, retry.maxAttempts ?? 3));
  const baseDelayMs = retry.baseDelayMs ?? 25;
  const sleep =
    retry.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let lastError: StorageError | undefined;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await withTransaction(connector, options, fn);
    } catch (error) {
      const mapped = mapPostgresError(error);
      lastError = mapped;
      const canRetry =
        attempt < maxAttempts &&
        (mapped.code === 'SERIALIZATION_FAILURE' || mapped.code === 'DEADLOCK_DETECTED');
      if (!canRetry) throw mapped;

      const jitter = Math.floor(Math.random() * baseDelayMs);
      await sleep(baseDelayMs * attempt + jitter);
    }
  }

  throw lastError ?? new StorageError('TRANSACTION_FAILED', 'Transaction failed after retries.');
}

/**
 * Allocates the next strictly commit-ordered sequence for a project inside an active transaction.
 * Throws if called outside `withTransaction` to prevent accidental commit-order gaps.
 */
export async function nextProjectChangeSequence(
  tx: DbExecutor,
  workspaceId: string,
  projectId: string,
): Promise<string> {
  if (!isTransactionExecutor(tx)) {
    throw new StorageError(
      'TRANSACTION_FAILED',
      'Change-log sequence allocation must run inside an active transaction.',
    );
  }
  const result = await tx.query<{ seq: string }>(
    'SELECT private.next_project_change_sequence($1::uuid, $2::uuid)::text AS seq',
    [workspaceId, projectId],
  );
  const seq = result.rows[0]?.seq;
  if (!seq) {
    throw new StorageError('TRANSACTION_FAILED', 'Failed to allocate project change sequence.');
  }
  return seq;
}
