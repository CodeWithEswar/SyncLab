import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import {
  DEFAULT_LOCAL_RESOURCE_LIMITS,
  LocalStorageError,
  type IntegrityCheckResult,
  type LocalDatabaseScope,
  type LocalDiagnosticsSnapshot,
  type LocalMigrationRecord,
  type LocalSchemaInfo,
  type LocalTableInfo,
  type PersistenceMode,
  type TableRowsPage,
} from '@synclab/storage-contracts';
import { LOCAL_MIGRATIONS, LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import {
  SAH_POOL_MIN_FREE_SLOTS,
  isSahPoolFullError,
  sharedSahPoolManager,
  type SahPoolUtilLike,
} from './sah-pool-manager.js';

export {
  SAH_POOL_CRITICAL_UTILIZATION_PCT,
  SAH_POOL_GROWTH_STEP,
  SAH_POOL_HIGH_UTILIZATION_PCT,
  SAH_POOL_INITIAL_CAPACITY,
  SAH_POOL_MAX_CAPACITY,
  SAH_POOL_MIN_FREE_SLOTS,
  SAH_POOL_VFS_NAME,
  SahPoolManager,
  classifyPoolHealth,
  computeTargetPoolCapacity,
  isSahPoolFullError,
  sharedSahPoolManager,
  type SahPoolDiagnostics,
  type SahPoolHealthState,
  type SahPoolUtilLike,
} from './sah-pool-manager.js';

export interface BrowserOpenOptions {
  readonly databaseId: string;
  /** Optional scope metadata stored and validated inside `local_metadata`. */
  readonly scope?: LocalDatabaseScope | undefined;
  /**
   * Explicitly opt into temporary in-memory mode when OPFS is unavailable.
   * Never silently downgrades durable `opfs` to `memory` (OFF-010, OFF-024).
   */
  readonly allowMemoryFallback: boolean;
}

export interface BrowserSqliteOpenResult {
  readonly persistenceMode: PersistenceMode;
  readonly schemaVersion: number;
  readonly poolUtilActive: boolean;
}

const RESTRICTED_INTERNAL_TABLES = new Set<string>(['local_fencing_state', 'local_leases']);
const SAFE_SQL_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

interface SqliteOo1Db {
  exec(sql: string, opts?: { bind?: (string | number | null)[] }): unknown;
  selectValue(sql: string, bind?: (string | number | null)[]): unknown;
  selectObjects(sql: string, bind?: (string | number | null)[]): Record<string, unknown>[];
  close(): void;
}

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

function normalizeCell(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Uint8Array) return `[blob ${value.byteLength} B]`;
  return String(value);
}

/**
 * Persistent browser SQLite WASM session designed to live exclusively inside a dedicated
 * module Web Worker (OFF-011). Uses `opfs-sahpool` VFS when available so durable OPFS
 * persistence works WITHOUT requiring global COOP/COEP headers that can break OAuth flows.
 */
export class BrowserSqliteSession {
  public readonly databaseId: string;
  public readonly persistenceMode: PersistenceMode;
  public readonly poolUtilActive: boolean;

  private readonly db: SqliteOo1Db;
  private closed = false;
  private lastIntegrityCheck: IntegrityCheckResult | null = null;
  private lastOperationDurationMs: number | null = null;

  private constructor(
    databaseId: string,
    db: SqliteOo1Db,
    persistenceMode: PersistenceMode,
    poolUtilActive: boolean,
  ) {
    this.databaseId = databaseId;
    this.db = db;
    this.persistenceMode = persistenceMode;
    this.poolUtilActive = poolUtilActive;
  }

  public static async open(options: BrowserOpenOptions): Promise<BrowserSqliteSession> {
    if (!/^synclab-(?:acct|guest)-[a-f0-9]{16}$/.test(options.databaseId)) {
      throw new LocalStorageError(
        'DATABASE_SCOPE_MISMATCH',
        'Invalid derived database identifier.',
      );
    }

    let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>;
    try {
      sqlite3 = await sqlite3InitModule();
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new LocalStorageError(
        'WASM_INITIALIZATION_FAILED',
        `SQLite WebAssembly module failed to initialize: ${detail.slice(0, 180)}`,
        { cause: err },
      );
    }

    let db: SqliteOo1Db | null = null;
    let persistenceMode: PersistenceMode = 'opfs';
    let poolUtilActive = false;
    let activePoolUtil: SahPoolUtilLike | null = null;

    try {
      if (typeof sqlite3.installOpfsSAHPoolVfs === 'function') {
        const poolUtil = await sharedSahPoolManager.getOrInstall(async (opts) => {
          return (await sqlite3.installOpfsSAHPoolVfs(opts)) as unknown as SahPoolUtilLike;
        });
        activePoolUtil = poolUtil;
        poolUtilActive = true;
        // Ensure existing persisted pools (including legacy 6-slot pools) have
        // bounded free slots for the database file + rollback journal before opening.
        await sharedSahPoolManager.ensureHeadroom(poolUtil, SAH_POOL_MIN_FREE_SLOTS);
        db = new poolUtil.OpfsSAHPoolDb(`/${options.databaseId}.sqlite3`) as unknown as SqliteOo1Db;
        persistenceMode = 'opfs';
      } else if (options.allowMemoryFallback) {
        db = new sqlite3.oo1.DB(':memory:', 'ct') as unknown as SqliteOo1Db;
        persistenceMode = 'memory';
      } else {
        throw new LocalStorageError(
          'PERSISTENCE_UNAVAILABLE',
          'Durable OPFS storage is unavailable. Acknowledge temporary in-memory mode explicitly to continue.',
        );
      }

      db.exec('PRAGMA foreign_keys = ON;');
      const currentVersion = Number(db.selectValue('PRAGMA user_version') ?? 0);
      if (currentVersion > LOCAL_SCHEMA_VERSION) {
        throw new LocalStorageError(
          'SCHEMA_INCOMPATIBLE',
          `Local database version (${currentVersion}) exceeds supported version (${LOCAL_SCHEMA_VERSION}).`,
        );
      }

      for (const mig of LOCAL_MIGRATIONS) {
        if (mig.version <= currentVersion) continue;
        db.exec('BEGIN IMMEDIATE;');
        try {
          db.exec(mig.sql);
          db.exec(
            `INSERT INTO local_migrations (id, version, name, applied_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT (id) DO NOTHING;`,
            { bind: [mig.id, mig.version, mig.name, new Date().toISOString()] },
          );
          db.exec(`PRAGMA user_version = ${mig.version};`);
          db.exec('COMMIT;');
        } catch (err) {
          try {
            db.exec('ROLLBACK;');
          } catch {
            // Preserve migration failure error.
          }
          throw new LocalStorageError(
            'MIGRATION_FAILED',
            `Local migration ${mig.id} failed and rolled back.`,
            { cause: err },
          );
        }
      }

      if (options.scope) {
        const updateScopeMetadata = () => {
          const existing = db?.selectObjects(
            'SELECT database_id, account_id, workspace_id, project_id, device_id FROM local_metadata LIMIT 1;',
          )[0];
          const now = new Date().toISOString();
          if (!existing) {
            db?.exec(
              `INSERT INTO local_metadata
                 (database_id, account_id, workspace_id, project_id, device_id, schema_version, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
              {
                bind: [
                  options.databaseId,
                  options.scope?.accountId ?? '',
                  options.scope?.workspaceId ?? '',
                  options.scope?.projectId ?? '',
                  options.scope?.deviceId ?? '',
                  LOCAL_SCHEMA_VERSION,
                  now,
                  now,
                ],
              },
            );
          } else if (
            String(existing['database_id']) !== options.databaseId ||
            String(existing['account_id']) !== options.scope?.accountId ||
            String(existing['workspace_id']) !== options.scope?.workspaceId ||
            String(existing['project_id']) !== options.scope?.projectId ||
            String(existing['device_id']) !== options.scope?.deviceId
          ) {
            throw new LocalStorageError(
              'DATABASE_SCOPE_MISMATCH',
              'Existing database metadata does not match the requested identity/workspace scope.',
            );
          } else {
            db?.exec(
              'UPDATE local_metadata SET schema_version = ?, updated_at = ? WHERE database_id = ?;',
              { bind: [LOCAL_SCHEMA_VERSION, now, options.databaseId] },
            );
          }
        };

        if (activePoolUtil) {
          await sharedSahPoolManager.runWithPoolRecovery(
            activePoolUtil,
            { minFreeSlots: 4, safeToRetry: true },
            updateScopeMetadata,
          );
        } else {
          updateScopeMetadata();
        }
      }

      return new BrowserSqliteSession(options.databaseId, db, persistenceMode, poolUtilActive);
    } catch (err) {
      db?.close();
      if (err instanceof LocalStorageError) throw err;
      const detail = err instanceof Error ? err.message : String(err);
      if (isSahPoolFullError(err)) {
        const diag = sharedSahPoolManager.getDiagnostics(activePoolUtil);
        const usage = diag ? ` (${diag.occupiedFileSlots}/${diag.poolCapacity} slots used)` : '';
        throw new LocalStorageError(
          'SAH_POOL_EXHAUSTED',
          `Local database storage has reached its file allocation capacity${usage}. Existing local data has been preserved.`,
          { cause: err },
        );
      }
      throw new LocalStorageError(
        'DATABASE_OPEN_FAILED',
        `Unable to open browser SQLite database: ${detail.slice(0, 180)}`,
        { cause: err },
      );
    }
  }

  private assertOpen(): SqliteOo1Db {
    if (this.closed) {
      throw new LocalStorageError('DATABASE_NOT_READY', 'Browser SQLite session is closed.');
    }
    return this.db;
  }

  private listExistingTableNames(): string[] {
    const db = this.assertOpen();
    const rows = db.selectObjects(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name ASC;`,
    );
    return rows.map((r) => String(r['name'])).filter((n) => SAFE_SQL_IDENT.test(n));
  }

  public inspectSchema(): LocalSchemaInfo {
    const db = this.assertOpen();
    const tableNames = this.listExistingTableNames();
    const tables: LocalTableInfo[] = tableNames.map((name) => {
      const colRows = db.selectObjects(`PRAGMA table_info(${quoteIdent(name)});`);
      const idxRows = db.selectObjects(`PRAGMA index_list(${quoteIdent(name)});`);
      return {
        name,
        columns: colRows.map((c) => ({
          name: String(c['name']),
          type: String(c['type'] ?? ''),
          notNull: Number(c['notnull'] ?? 0) === 1,
          primaryKey: Number(c['pk'] ?? 0) > 0,
        })),
        indexes: idxRows.map((i) => String(i['name'])),
      };
    });

    const migRows = db.selectObjects(
      'SELECT id, version, name, applied_at FROM local_migrations ORDER BY version ASC;',
    );
    const migrations: LocalMigrationRecord[] = migRows.map((m) => ({
      id: String(m['id']),
      version: Number(m['version']),
      name: String(m['name']),
      appliedAt: String(m['applied_at']),
    }));

    return {
      schemaVersion: Number(db.selectValue('PRAGMA user_version') ?? 0),
      tables,
      migrations,
    };
  }

  public getDiagnostics(): LocalDiagnosticsSnapshot {
    const db = this.assertOpen();
    const started = performance.now();
    const queueStates: Record<string, number> = {};
    for (const row of db.selectObjects(
      'SELECT status, count(*) AS total FROM local_outbox GROUP BY status',
    )) {
      queueStates[String(row['status'])] = Number(row['total']);
    }
    const colCount = Number(db.selectValue('SELECT count(*) FROM local_collections;') ?? 0);
    const recCount = Number(
      db.selectValue('SELECT count(*) FROM local_records WHERE deleted_at IS NULL;') ?? 0,
    );
    const ver = Number(db.selectValue('PRAGMA user_version') ?? 0);
    this.lastOperationDurationMs = Math.round((performance.now() - started) * 100) / 100;

    const poolDiag = this.poolUtilActive ? sharedSahPoolManager.getDiagnostics() : null;

    return {
      databaseId: this.databaseId,
      persistenceMode: this.persistenceMode,
      lifecycleState: 'ready',
      schemaVersion: ver,
      collectionCount: colCount,
      queueStates,
      pendingOperations: queueStates['pending'] ?? 0,
      recordCount: recCount,
      lastOperationDurationMs: this.lastOperationDurationMs,
      lastIntegrityCheck: this.lastIntegrityCheck,
      lastError: null,
      ...(poolDiag
        ? {
            vfsName: poolDiag.vfsName,
            poolCapacity: poolDiag.poolCapacity,
            occupiedFileSlots: poolDiag.occupiedFileSlots,
            availableFileSlots: poolDiag.availableFileSlots,
            poolUtilizationPct: poolDiag.utilizationPct,
            poolSafetyReserve: poolDiag.safetyReserve,
            poolMaxCapacity: poolDiag.maxCapacity,
            poolHealthState: poolDiag.healthState,
            poolRecoveryAttempts: poolDiag.recoveryAttempts,
            poolLastExpandedAt: poolDiag.lastExpandedAt,
          }
        : {}),
    };
  }

  public getTableCounts(): Record<string, number> {
    const db = this.assertOpen();
    const counts: Record<string, number> = {};
    for (const name of this.listExistingTableNames()) {
      if (RESTRICTED_INTERNAL_TABLES.has(name)) continue;
      counts[name] = Number(db.selectValue(`SELECT count(*) FROM ${quoteIdent(name)};`) ?? 0);
    }
    return counts;
  }

  public listTableRows(tableName: string, limit = 25, offset = 0): TableRowsPage {
    const db = this.assertOpen();
    if (!SAFE_SQL_IDENT.test(tableName) || RESTRICTED_INTERNAL_TABLES.has(tableName)) {
      throw new LocalStorageError(
        'CONSTRAINT_VIOLATION',
        'Requested table is restricted or invalid.',
      );
    }
    const existing = new Set(this.listExistingTableNames());
    if (!existing.has(tableName)) {
      throw new LocalStorageError('CONSTRAINT_VIOLATION', `Table "${tableName}" does not exist.`);
    }
    const safeLimit = Math.max(
      1,
      Math.min(DEFAULT_LOCAL_RESOURCE_LIMITS.maxQueryLimit, Math.trunc(limit)),
    );
    const safeOffset = Math.max(0, Math.trunc(offset));
    const quoted = quoteIdent(tableName);

    const colRows = db.selectObjects(`PRAGMA table_info(${quoted});`);
    const columns = colRows.map((c) => String(c['name']));
    const totalCount = Number(db.selectValue(`SELECT count(*) FROM ${quoted};`) ?? 0);
    const rawRows = db.selectObjects(`SELECT * FROM ${quoted} LIMIT ? OFFSET ?;`, [
      safeLimit,
      safeOffset,
    ]);

    const rows = rawRows.map((raw) => {
      const normalized: Record<string, string | number | null> = {};
      for (const col of columns) {
        normalized[col] = normalizeCell(raw[col]);
      }
      return normalized;
    });

    return { tableName, columns, rows, totalCount, limit: safeLimit, offset: safeOffset };
  }

  public verifyIntegrity(mode: 'quick' | 'full' = 'quick'): IntegrityCheckResult {
    const db = this.assertOpen();
    const started = performance.now();
    const pragma = mode === 'full' ? 'PRAGMA integrity_check;' : 'PRAGMA quick_check;';
    const detail = String(db.selectValue(pragma) ?? 'unknown');
    const fkRows = db.selectObjects('PRAGMA foreign_key_check;');
    this.lastOperationDurationMs = Math.round((performance.now() - started) * 100) / 100;

    const result: IntegrityCheckResult = {
      mode,
      ok: detail.toLowerCase() === 'ok' && fkRows.length === 0,
      detail,
      foreignKeyIssues: fkRows.length,
      checkedAt: new Date().toISOString(),
    };
    this.lastIntegrityCheck = result;
    return result;
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}

/**
 * Convenience one-shot opener retained for backwards compatibility.
 * Opens, runs migrations, reports result, and closes the session.
 */
export async function initializeBrowserSqlite(
  options: BrowserOpenOptions,
): Promise<BrowserSqliteOpenResult> {
  const session = await BrowserSqliteSession.open(options);
  try {
    return {
      persistenceMode: session.persistenceMode,
      schemaVersion: session.inspectSchema().schemaVersion,
      poolUtilActive: session.poolUtilActive,
    };
  } finally {
    session.close();
  }
}
