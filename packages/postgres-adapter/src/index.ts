export {
  postgresAdapterConfigSchema,
  validatePostgresConfig,
  type PostgresAdapterConfig,
} from './config.js';
export {
  POSTGRES_STORAGE_CAPABILITIES,
  PostgresClientManager,
  type QueryTelemetryEvent,
} from './client.js';
export { mapPostgresError } from './errors.js';
export {
  isTransactionExecutor,
  nextProjectChangeSequence,
  withRetryableTransaction,
  withTransaction,
  type DbExecutor,
  type QueryResultLike,
  type RetryOptions,
  type ScopedTransactionExecutor,
  type TransactionClient,
  type TransactionConnector,
} from './transactions.js';
export { PostgresCollectionRepository } from './repositories/collection-repository.js';
export {
  PostgresPushProcessor,
  type AuthoritativeReceiptRow,
  type ChangeLogEntryRow,
  type ProcessOperationInput,
} from './repositories/push-processor.js';
export {
  PostgresPullRepository,
  type PullChangesResult,
  type SnapshotPageResult,
} from './repositories/pull-repository.js';
