import { Pool, type PoolConfig } from 'pg';
import { REQUIRED_DATA_FOUNDATION_TABLES } from '@synclab/database-types';
import { type DatabaseDiagnostics, type StorageCapabilities } from '@synclab/storage-contracts';
import { validatePostgresConfig, type PostgresAdapterConfig } from './config.js';
import { mapPostgresError } from './errors.js';
import type { DbExecutor, QueryResultLike, TransactionConnector } from './transactions.js';

export const POSTGRES_STORAGE_CAPABILITIES: StorageCapabilities = {
  kind: 'postgres',
  authoritative: true,
  supportsRowLevelSecurity: true,
  supportsSerializableTransactions: true,
  supportsCommitSafeCursorAllocation: true,
  supportsLocalOutbox: false,
};

export interface QueryTelemetryEvent {
  readonly operation: string;
  readonly durationMs: number;
  readonly ok: boolean;
  readonly errorCode?: string;
}

/**
 * Server-only PostgreSQL pool manager with validated TLS, timeouts, parameterized
 * query helpers, graceful shutdown, and safe schema diagnostics (DB-008, DB-009, DB-022).
 */
export class PostgresClientManager implements DbExecutor, TransactionConnector {
  private readonly pool: Pool;
  private readonly onTelemetry: ((event: QueryTelemetryEvent) => void) | undefined;
  private closed = false;

  constructor(
    rawConfig: Partial<PostgresAdapterConfig> & { readonly connectionString: string },
    onTelemetry?: (event: QueryTelemetryEvent) => void,
  ) {
    const config = validatePostgresConfig(rawConfig);
    this.onTelemetry = onTelemetry;

    const poolConfig: PoolConfig = {
      connectionString: config.connectionString,
      max: config.maxPoolSize,
      idleTimeoutMillis: config.idleTimeoutMs,
      connectionTimeoutMillis: config.connectionTimeoutMs,
      statement_timeout: config.statementTimeoutMs,
      ...(config.ssl
        ? {
            ssl: {
              rejectUnauthorized: !config.allowSelfSignedForLocalTest,
              ...(config.sslCa ? { ca: config.sslCa } : {}),
            },
          }
        : {}),
    };

    this.pool = new Pool(poolConfig);
  }

  public async connect() {
    try {
      return await this.pool.connect();
    } catch (error) {
      throw mapPostgresError(error);
    }
  }

  public async query<T = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResultLike<T>> {
    const started = performance.now();
    try {
      const res = await this.pool.query(text, values ? [...values] : undefined);
      this.onTelemetry?.({
        operation: 'query',
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        ok: true,
      });
      return {
        rows: res.rows as readonly T[],
        rowCount: res.rowCount,
      };
    } catch (error) {
      const mapped = mapPostgresError(error);
      this.onTelemetry?.({
        operation: 'query',
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        ok: false,
        errorCode: mapped.code,
      });
      throw mapped;
    }
  }

  /**
   * Runs safe connectivity and required-table readiness checks without exposing
   * credentials, raw connection strings, or table contents.
   */
  public async runDiagnostics(): Promise<DatabaseDiagnostics> {
    const checkedAt = new Date().toISOString();
    const started = performance.now();
    try {
      const res = await this.query<{ table_name: string }>(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name = ANY($1::text[])`,
        [REQUIRED_DATA_FOUNDATION_TABLES],
      );
      const present = new Set(res.rows.map((r) => r.table_name));
      const missingTables = REQUIRED_DATA_FOUNDATION_TABLES.filter((t) => !present.has(t));
      const latencyMs = Math.round((performance.now() - started) * 100) / 100;

      return {
        status: missingTables.length === 0 ? 'ready' : 'unavailable',
        checkedAt,
        latencyMs,
        requiredTablesPresent: missingTables.length === 0,
        missingTables,
        detail:
          missingTables.length === 0
            ? 'Connected and all required Phase 04–06 tables are present.'
            : `Connected, but ${missingTables.length} required table(s) are missing.`,
      };
    } catch (error) {
      const mapped = mapPostgresError(error);
      return {
        status: 'unavailable',
        checkedAt,
        latencyMs: null,
        requiredTablesPresent: false,
        missingTables: [],
        detail: mapped.message,
      };
    }
  }

  public async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.pool.end();
  }
}
