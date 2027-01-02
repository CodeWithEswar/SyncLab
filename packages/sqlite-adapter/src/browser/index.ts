import { openReplicaStores } from '../replica.js';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import {
  DEFAULT_LOCAL_RESOURCE_LIMITS,
  LocalStorageError,
  type IntegrityCheckResult,
  type LocalDatabaseScope,
  type LocalDiagnosticsSnapshot,
  type LocalEncryptionStatus,
  type LocalMigrationRecord,
  type LocalSchemaInfo,
  type LocalTableInfo,
  type PersistenceMode,
  type TableRowsPage,
} from '@synclab/storage-contracts';
import {
  ENCRYPTED_PLACEHOLDER,
  buildPayloadAad,
  decryptPayloadString,
  encryptPayloadString,
  isEncryptedEnvelopeString,
  isWebCryptoAvailable,
  rewrapEncryptionKey,
  setupEncryptionKeyBundle,
  unwrapEncryptionKey,
  type LocalEncryptionConfigRow,
} from '../crypto/payload-crypto.js';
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

const RESTRICTED_INTERNAL_TABLES = new Set<string>([
  'local_fencing_state',
  'local_leases',
  'local_encryption_config',
]);
const SAFE_SQL_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const ENCRYPTED_COLUMN_SPECS: Readonly<
  Record<string, { readonly idCol: string; readonly payloadCol: string }>
> = {
  local_records: { idCol: 'id', payloadCol: 'payload' },
  local_record_versions: { idCol: 'id', payloadCol: 'payload_snapshot' },
  local_outbox: { idCol: 'operation_id', payloadCol: 'canonical_envelope' },
};
const MAX_ENCRYPTED_COLUMN_LENGTH = 65_536;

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
  /** Non-extractable DEK kept strictly in Worker memory while unlocked. */
  private activeDek: CryptoKey | null = null;
  private activeKeyId: string | null = null;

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

  /** Only a scoped, unencrypted session may expose the mutation repositories. */
  public openReplica(scope: LocalDatabaseScope) {
    const db = this.assertOpen();
    const row = db.selectObjects('SELECT * FROM local_metadata LIMIT 1')[0];
    if (
      !row ||
      row['account_id'] !== scope.accountId ||
      row['workspace_id'] !== scope.workspaceId ||
      row['project_id'] !== scope.projectId ||
      row['device_id'] !== scope.deviceId
    )
      throw new LocalStorageError('DATABASE_SCOPE_MISMATCH', 'Replica scope mismatch.');
    const check = () => {
      this.assertOpen();
      if (db.selectValue('SELECT COUNT(*) FROM local_encryption_config'))
        throw new LocalStorageError(
          'DATABASE_NOT_READY',
          'Encrypted replicas require a compatible engine.',
        );
    };
    check();
    return openReplicaStores(scope, {
      exec(sql) {
        check();
        return db.exec(sql);
      },
      prepare(sql) {
        check();
        return {
          get: (...bind) => db.selectObjects(sql, bind)[0],
          all: (...bind) => db.selectObjects(sql, bind),
          run: (...bind) => db.exec(sql, { bind }),
        };
      },
    });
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
    const rawPageCount = Number(db.selectValue('PRAGMA page_count;') ?? 0);
    const rawPageSize = Number(db.selectValue('PRAGMA page_size;') ?? 0);
    const pageCount = Number.isFinite(rawPageCount) && rawPageCount >= 0 ? rawPageCount : 0;
    const pageSize = Number.isFinite(rawPageSize) && rawPageSize >= 0 ? rawPageSize : 0;
    const databaseSizeBytes = pageCount > 0 && pageSize > 0 ? pageCount * pageSize : undefined;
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
      ...(databaseSizeBytes !== undefined ? { pageCount, pageSize, databaseSizeBytes } : {}),
      lastOperationDurationMs: this.lastOperationDurationMs,
      lastIntegrityCheck: this.lastIntegrityCheck,
      encryption: this.getEncryptionStatus(),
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

  private readEncryptionConfigRow(): LocalEncryptionConfigRow | null {
    const db = this.assertOpen();
    const row = db.selectObjects(
      `SELECT key_id, algorithm, kdf, kdf_iterations, salt_b64, wrap_iv_b64,
              wrapped_key_b64, canary_iv_b64, canary_ct_b64, enabled_at, rotated_at
       FROM local_encryption_config WHERE id = 1 LIMIT 1;`,
    )[0];
    if (!row) return null;
    return {
      keyId: String(row['key_id']),
      algorithm: 'A256GCM',
      kdf: 'PBKDF2-SHA256',
      kdfIterations: Number(row['kdf_iterations']),
      saltB64: String(row['salt_b64']),
      wrapIvB64: String(row['wrap_iv_b64']),
      wrappedKeyB64: String(row['wrapped_key_b64']),
      canaryIvB64: String(row['canary_iv_b64']),
      canaryCtB64: String(row['canary_ct_b64']),
      enabledAt: String(row['enabled_at']),
      rotatedAt: row['rotated_at'] === null ? null : String(row['rotated_at']),
    };
  }

  public getEncryptionStatus(): LocalEncryptionStatus {
    this.assertOpen();
    if (!isWebCryptoAvailable()) {
      return {
        state: 'unavailable',
        algorithm: null,
        kdf: null,
        kdfIterations: null,
        keyId: null,
        scope: null,
        enabledAt: null,
        rotatedAt: null,
      };
    }
    let config: LocalEncryptionConfigRow | null = null;
    try {
      config = this.readEncryptionConfigRow();
    } catch {
      config = null;
    }
    if (!config) {
      return {
        state: 'disabled',
        algorithm: null,
        kdf: null,
        kdfIterations: null,
        keyId: null,
        scope: null,
        enabledAt: null,
        rotatedAt: null,
      };
    }
    const unlocked = this.activeDek !== null && this.activeKeyId === config.keyId;
    return {
      state: unlocked ? 'unlocked' : 'locked',
      algorithm: config.algorithm,
      kdf: config.kdf,
      kdfIterations: config.kdfIterations,
      keyId: config.keyId,
      scope: 'payload-columns',
      enabledAt: config.enabledAt,
      rotatedAt: config.rotatedAt,
    };
  }

  public async enableEncryption(passphrase: string): Promise<LocalEncryptionStatus> {
    const db = this.assertOpen();
    if (this.readEncryptionConfigRow()) {
      throw new LocalStorageError(
        'ENCRYPTION_ALREADY_ENABLED',
        'Payload encryption is already enabled on this local database.',
      );
    }

    const { config, dek } = await setupEncryptionKeyBundle(this.databaseId, passphrase);

    // Prepare all encrypted payloads in memory BEFORE opening the write transaction
    // so we keep the SQLite transaction strictly synchronous and atomic.
    const updates: { table: string; idCol: string; payloadCol: string; id: string; ct: string }[] =
      [];
    for (const [table, spec] of Object.entries(ENCRYPTED_COLUMN_SPECS)) {
      const rows = db.selectObjects(
        `SELECT ${quoteIdent(spec.idCol)} AS row_id, ${quoteIdent(spec.payloadCol)} AS payload_val
         FROM ${quoteIdent(table)};`,
      );
      for (const row of rows) {
        const rowId = String(row['row_id']);
        const rawVal = row['payload_val'] === null ? '' : String(row['payload_val']);
        if (isEncryptedEnvelopeString(rawVal)) continue;
        const ct = await encryptPayloadString(
          dek,
          config.keyId,
          rawVal,
          buildPayloadAad(this.databaseId, table, rowId, spec.payloadCol),
        );
        if (ct.length > MAX_ENCRYPTED_COLUMN_LENGTH) {
          throw new LocalStorageError(
            'CONSTRAINT_VIOLATION',
            `Encrypted payload for ${table}.${rowId} exceeds the 64 KiB column limit.`,
          );
        }
        updates.push({
          table,
          idCol: spec.idCol,
          payloadCol: spec.payloadCol,
          id: rowId,
          ct,
        });
      }
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(
        `INSERT INTO local_encryption_config
           (id, key_id, algorithm, kdf, kdf_iterations, salt_b64, wrap_iv_b64,
            wrapped_key_b64, canary_iv_b64, canary_ct_b64, enabled_at, rotated_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL);`,
        {
          bind: [
            config.keyId,
            config.algorithm,
            config.kdf,
            config.kdfIterations,
            config.saltB64,
            config.wrapIvB64,
            config.wrappedKeyB64,
            config.canaryIvB64,
            config.canaryCtB64,
            config.enabledAt,
          ],
        },
      );
      for (const upd of updates) {
        db.exec(
          `UPDATE ${quoteIdent(upd.table)} SET ${quoteIdent(upd.payloadCol)} = ? WHERE ${quoteIdent(upd.idCol)} = ?;`,
          { bind: [upd.ct, upd.id] },
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Preserve original error.
      }
      throw new LocalStorageError(
        'TRANSACTION_FAILED',
        'Failed to enable payload encryption; database rolled back unchanged.',
        { cause: err },
      );
    }

    this.activeDek = dek;
    this.activeKeyId = config.keyId;
    return this.getEncryptionStatus();
  }

  public async unlockEncryption(passphrase: string): Promise<LocalEncryptionStatus> {
    this.assertOpen();
    const config = this.readEncryptionConfigRow();
    if (!config) {
      throw new LocalStorageError(
        'ENCRYPTION_NOT_ENABLED',
        'Payload encryption is not enabled on this local database.',
      );
    }
    const dek = await unwrapEncryptionKey(this.databaseId, config, passphrase);
    this.activeDek = dek;
    this.activeKeyId = config.keyId;
    return this.getEncryptionStatus();
  }

  public lockEncryption(): LocalEncryptionStatus {
    this.assertOpen();
    this.activeDek = null;
    this.activeKeyId = null;
    return this.getEncryptionStatus();
  }

  public async rotateEncryptionPassphrase(
    currentPassphrase: string,
    newPassphrase: string,
  ): Promise<LocalEncryptionStatus> {
    const db = this.assertOpen();
    const config = this.readEncryptionConfigRow();
    if (!config) {
      throw new LocalStorageError(
        'ENCRYPTION_NOT_ENABLED',
        'Payload encryption is not enabled on this local database.',
      );
    }
    const rotated = await rewrapEncryptionKey(
      this.databaseId,
      config,
      currentPassphrase,
      newPassphrase,
    );
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(
        `UPDATE local_encryption_config
         SET kdf_iterations = ?, salt_b64 = ?, wrap_iv_b64 = ?, wrapped_key_b64 = ?, rotated_at = ?
         WHERE id = 1;`,
        {
          bind: [
            rotated.config.kdfIterations,
            rotated.config.saltB64,
            rotated.config.wrapIvB64,
            rotated.config.wrappedKeyB64,
            rotated.config.rotatedAt,
          ],
        },
      );
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Preserve original error.
      }
      throw new LocalStorageError(
        'TRANSACTION_FAILED',
        'Failed to rotate encryption passphrase; previous passphrase remains active.',
        { cause: err },
      );
    }
    this.activeDek = rotated.dek;
    this.activeKeyId = rotated.config.keyId;
    return this.getEncryptionStatus();
  }

  public async disableEncryption(passphrase: string): Promise<LocalEncryptionStatus> {
    const db = this.assertOpen();
    const config = this.readEncryptionConfigRow();
    if (!config) {
      throw new LocalStorageError(
        'ENCRYPTION_NOT_ENABLED',
        'Payload encryption is not enabled on this local database.',
      );
    }
    const dek = await unwrapEncryptionKey(this.databaseId, config, passphrase);

    const updates: { table: string; idCol: string; payloadCol: string; id: string; pt: string }[] =
      [];
    for (const [table, spec] of Object.entries(ENCRYPTED_COLUMN_SPECS)) {
      const rows = db.selectObjects(
        `SELECT ${quoteIdent(spec.idCol)} AS row_id, ${quoteIdent(spec.payloadCol)} AS payload_val
         FROM ${quoteIdent(table)};`,
      );
      for (const row of rows) {
        const rowId = String(row['row_id']);
        const rawVal = row['payload_val'] === null ? '' : String(row['payload_val']);
        if (!isEncryptedEnvelopeString(rawVal)) continue;
        const pt = await decryptPayloadString(
          dek,
          rawVal,
          buildPayloadAad(this.databaseId, table, rowId, spec.payloadCol),
        );
        updates.push({
          table,
          idCol: spec.idCol,
          payloadCol: spec.payloadCol,
          id: rowId,
          pt,
        });
      }
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const upd of updates) {
        db.exec(
          `UPDATE ${quoteIdent(upd.table)} SET ${quoteIdent(upd.payloadCol)} = ? WHERE ${quoteIdent(upd.idCol)} = ?;`,
          { bind: [upd.pt, upd.id] },
        );
      }
      db.exec('DELETE FROM local_encryption_config WHERE id = 1;');
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Preserve original error.
      }
      throw new LocalStorageError(
        'TRANSACTION_FAILED',
        'Failed to disable payload encryption; database remained encrypted.',
        { cause: err },
      );
    }

    this.activeDek = null;
    this.activeKeyId = null;
    return this.getEncryptionStatus();
  }

  public async listTableRowsDecrypted(
    tableName: string,
    limit = 25,
    offset = 0,
  ): Promise<TableRowsPage> {
    const page = this.listTableRows(tableName, limit, offset);
    const spec = ENCRYPTED_COLUMN_SPECS[tableName];
    if (!spec) return page;

    const dek = this.activeDek;
    const processedRows: Record<string, string | number | null>[] = [];
    for (const row of page.rows) {
      const val = row[spec.payloadCol];
      if (typeof val !== 'string' || !isEncryptedEnvelopeString(val)) {
        processedRows.push(row);
        continue;
      }
      if (!dek) {
        processedRows.push({
          ...row,
          [spec.payloadCol]: ENCRYPTED_PLACEHOLDER,
        });
        continue;
      }
      const rowId = String(row[spec.idCol] ?? '');
      try {
        const decrypted = await decryptPayloadString(
          dek,
          val,
          buildPayloadAad(this.databaseId, tableName, rowId, spec.payloadCol),
        );
        processedRows.push({
          ...row,
          [spec.payloadCol]: decrypted,
        });
      } catch {
        processedRows.push({
          ...row,
          [spec.payloadCol]: '[Decryption failed — integrity check mismatch]',
        });
      }
    }

    return { ...page, rows: processedRows };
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
    this.activeDek = null;
    this.activeKeyId = null;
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
