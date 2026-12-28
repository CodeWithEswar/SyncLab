import { StorageError, type DatabaseErrorCode } from '@synclab/storage-contracts';

interface PgErrorLike {
  readonly code?: unknown;
  readonly message?: unknown;
}

/**
 * Translates raw PostgreSQL SQLSTATE errors into safe, classified `StorageError`
 * instances without exposing SQL text, parameters, or internal schema paths (DB-023).
 */
export function mapPostgresError(error: unknown): StorageError {
  if (error instanceof StorageError) return error;

  const pgErr = (typeof error === 'object' && error !== null ? error : {}) as PgErrorLike;
  const sqlState = typeof pgErr.code === 'string' ? pgErr.code : undefined;

  let code: DatabaseErrorCode = 'UNKNOWN_DATABASE_ERROR';
  let message = 'A database error occurred.';

  if (sqlState) {
    if (
      sqlState.startsWith('08') ||
      sqlState === '57P01' ||
      sqlState === '57P02' ||
      sqlState === '57P03'
    ) {
      code = 'CONNECTION_UNAVAILABLE';
      message = 'Database connection is unavailable.';
    } else if (sqlState === '40001') {
      code = 'SERIALIZATION_FAILURE';
      message = 'Transaction aborted due to a concurrent serialization conflict.';
    } else if (sqlState === '40P01') {
      code = 'DEADLOCK_DETECTED';
      message = 'Transaction aborted due to a database deadlock.';
    } else if (sqlState === '57014') {
      code = 'QUERY_TIMEOUT';
      message = 'Database statement exceeded the configured timeout.';
    } else if (sqlState === '23505') {
      code = 'UNIQUE_CONFLICT';
      message = 'A record with the same unique identifier already exists.';
    } else if (sqlState === '23503') {
      code = 'FOREIGN_KEY_VIOLATION';
      message = 'Referenced parent resource does not exist in this scope.';
    } else if (
      sqlState === '23514' ||
      sqlState === '23502' ||
      sqlState === '22P02' ||
      sqlState === '22023'
    ) {
      code = 'CONSTRAINT_VIOLATION';
      message = 'Data violated a database integrity constraint.';
    } else if (sqlState === '42501') {
      code = 'AUTHORIZATION_DENIED';
      message = 'Database access denied.';
    } else if (sqlState === '42P01' || sqlState === '42703') {
      code = 'SCHEMA_INCOMPATIBLE';
      message = 'Database schema is incompatible with the running application version.';
    } else if (sqlState === 'P0002') {
      code = 'RESOURCE_NOT_FOUND';
      message = 'Requested resource was not found.';
    }
  }

  return new StorageError(code, message, {
    ...(sqlState !== undefined ? { sqlState } : {}),
    cause: error,
  });
}
