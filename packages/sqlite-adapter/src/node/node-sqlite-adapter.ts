import { mkdirSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_LOCAL_RESOURCE_LIMITS,
  LocalStorageError,
  deriveDatabaseId,
  localCollectionInputSchema,
  localDatabaseScopeSchema,
  localRecordInsertSchema,
  serializeLocalStorageError,
  type IntegrityCheckResult,
  type JsonObject,
  type LocalCollection,
  type LocalDatabaseScope,
  type LocalDiagnosticsSnapshot,
  type LocalMetadata,
  type LocalMigrationRecord,
  type LocalRecord,
  type LocalSchemaInfo,
  type LocalTableInfo,
  type PersistenceMode,
  type SerializedLocalStorageError,
} from '@synclab/storage-contracts';
import { DatabaseLifecycleMachine } from '../connection/lifecycle.js';
import { LOCAL_MIGRATIONS, LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';
import { BoundedStatementCache, type StatementCacheMetrics } from './prepared-statement-cache.js';

export interface NodeSqliteAdapterOptions {
  readonly scope: LocalDatabaseScope;
  /** Explicit persistence mode: 'node-file' or 'memory'. Never silently downgraded. */
  readonly mode: 'node-file' | 'memory';
  /** Base directory for file-backed databases (required when mode === 'node-file'). */
  readonly rootDir?: string;
}

function resolveSafeDatabasePath(rootDir: string, databaseId: string): string {
  if (!/^synclab-(?:acct|guest)-[a-f0-9]{16}$/.test(databaseId)) {
    throw new LocalStorageError('DATABASE_SCOPE_MISMATCH', 'Invalid derived database identifier.');
  }
  mkdirSync(rootDir, { recursive: true });
  const canonicalRoot = realpathSync(rootDir);
  const candidate = resolve(canonicalRoot, `${databaseId}.sqlite`);
  if (!candidate.startsWith(`${canonicalRoot}${sep}`)) {
    throw new LocalStorageError('DATABASE_SCOPE_MISMATCH', 'Database path escapes storage root.');
  }
  mkdirSync(dirname(candidate), { recursive: true });
  return candidate;
}

function parseJsonObject(raw: unknown): JsonObject {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : {};
  } catch {
    return {};
  }
}

/**
 * Node.js SQLite storage adapter powered by Node's built-in `node:sqlite` (`DatabaseSync`).
 * Provides real file-backed WAL durability, atomic transactions, versioned migrations,
 * integrity checks, and strict scope isolation (OFF-004..OFF-018).
 *
 * Strictly server/Node/test-only — forbidden in browser bundles.
 */
export class NodeSqliteAdapter {
  public readonly databaseId: string;
  public readonly scope: LocalDatabaseScope;
  public readonly persistenceMode: PersistenceMode;
  public readonly filePath: string | null;

  private readonly lifecycle = new DatabaseLifecycleMachine();
  private readonly statementCache = new BoundedStatementCache(64);
  private db: DatabaseSync | null = null;
  private lastIntegrityCheck: IntegrityCheckResult | null = null;
  private lastOperationDurationMs: number | null = null;
  private lastError: SerializedLocalStorageError | null = null;

  constructor(options: NodeSqliteAdapterOptions) {
    this.scope = localDatabaseScopeSchema.parse(options.scope);
    this.databaseId = deriveDatabaseId(this.scope);
    this.persistenceMode = options.mode;

    if (options.mode === 'node-file') {
      if (!options.rootDir) {
        throw new LocalStorageError(
          'DATABASE_OPEN_FAILED',
          'rootDir is required for node-file persistence mode.',
        );
      }
      this.filePath = resolveSafeDatabasePath(options.rootDir, this.databaseId);
    } else {
      this.filePath = null;
    }
  }

  public getLifecycleState() {
    return this.lifecycle.getState();
  }

  public open(): void {
    if (this.lifecycle.getState() === 'ready') return;
    this.lifecycle.transition('opening');

    try {
      const target = this.filePath ?? ':memory:';
      const db = new DatabaseSync(target);
      db.exec('PRAGMA foreign_keys = ON;');
      db.exec('PRAGMA busy_timeout = 5000;');
      if (this.persistenceMode === 'node-file') {
        db.exec('PRAGMA journal_mode = WAL;');
        db.exec('PRAGMA synchronous = FULL;');
      }
      this.db = db;

      this.lifecycle.transition('migrating');
      this.applyMigrationsAndValidateScope(db);
      this.lifecycle.transition('ready');
    } catch (err) {
      const mapped =
        err instanceof LocalStorageError
          ? err
          : new LocalStorageError('DATABASE_OPEN_FAILED', 'Failed to open local SQLite database.', {
              cause: err,
            });
      this.lastError = serializeLocalStorageError(mapped);
      this.lifecycle.transition('failed');
      if (this.db) {
        try {
          this.db.close();
        } catch {
          // Preserve original error
        }
        this.db = null;
      }
      throw mapped;
    }
  }

  private applyMigrationsAndValidateScope(db: DatabaseSync): void {
    const versionRow = db.prepare('PRAGMA user_version').get() as
      { user_version?: number } | undefined;
    const currentVersion = Number(versionRow?.user_version ?? 0);

    // Fail safely on unknown newer database schemas (OFF-015) — never reset (OFF-018).
    if (currentVersion > LOCAL_SCHEMA_VERSION) {
      throw new LocalStorageError(
        'SCHEMA_INCOMPATIBLE',
        `Database schema version (${currentVersion}) is newer than supported (${LOCAL_SCHEMA_VERSION}).`,
      );
    }

    for (const migration of LOCAL_MIGRATIONS) {
      if (migration.version <= currentVersion) continue;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec(migration.sql);
        db.prepare(
          `INSERT INTO local_migrations (id, version, name, applied_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT (id) DO NOTHING`,
        ).run(migration.id, migration.version, migration.name, new Date().toISOString());
        db.exec(`PRAGMA user_version = ${migration.version}`);
        db.exec('COMMIT');
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Ignore secondary rollback error
        }
        throw new LocalStorageError(
          'MIGRATION_FAILED',
          `Local migration ${migration.id} failed and was rolled back.`,
          { cause: err },
        );
      }
    }

    // Validate or persist immutable database ownership metadata (OFF-004, OFF-005).
    const existing = db
      .prepare(
        'SELECT database_id, account_id, workspace_id, project_id, device_id FROM local_metadata LIMIT 1',
      )
      .get() as
      | {
          database_id: string;
          account_id: string;
          workspace_id: string;
          project_id: string;
          device_id: string;
        }
      | undefined;

    const now = new Date().toISOString();
    if (!existing) {
      db.prepare(
        `INSERT INTO local_metadata
           (database_id, account_id, workspace_id, project_id, device_id, schema_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        this.databaseId,
        this.scope.accountId,
        this.scope.workspaceId,
        this.scope.projectId,
        this.scope.deviceId,
        LOCAL_SCHEMA_VERSION,
        now,
        now,
      );
    } else if (
      existing.database_id !== this.databaseId ||
      existing.account_id !== this.scope.accountId ||
      existing.workspace_id !== this.scope.workspaceId ||
      existing.project_id !== this.scope.projectId ||
      existing.device_id !== this.scope.deviceId
    ) {
      throw new LocalStorageError(
        'DATABASE_SCOPE_MISMATCH',
        'Existing database metadata does not match the requested identity/workspace scope.',
      );
    } else {
      db.prepare(
        'UPDATE local_metadata SET schema_version = ?, updated_at = ? WHERE database_id = ?',
      ).run(LOCAL_SCHEMA_VERSION, now, this.databaseId);
    }
  }

  private requireDb(): DatabaseSync {
    this.lifecycle.assertReady();
    if (!this.db) {
      throw new LocalStorageError('DATABASE_NOT_READY', 'Database handle is not initialized.');
    }
    return this.db;
  }

  public transaction<T>(fn: () => T): T {
    const db = this.requireDb();
    const started = performance.now();
    this.lifecycle.enterTransaction();
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      this.lastOperationDurationMs = Math.round((performance.now() - started) * 100) / 100;
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      const mapped =
        err instanceof LocalStorageError
          ? err
          : new LocalStorageError(
              'TRANSACTION_FAILED',
              'Local SQLite transaction failed and rolled back.',
              {
                cause: err,
              },
            );
      this.lastError = serializeLocalStorageError(mapped);
      throw mapped;
    } finally {
      this.lifecycle.exitTransaction();
    }
  }

  public getStatementCacheMetrics(): StatementCacheMetrics {
    return this.statementCache.getMetrics();
  }

  public getMetadata(): LocalMetadata {
    const db = this.requireDb();
    const row = this.statementCache
      .prepare(db, 'SELECT * FROM local_metadata WHERE database_id = ? LIMIT 1')
      .get(this.databaseId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new LocalStorageError('DATABASE_CORRUPTED', 'Missing local_metadata row.');
    }
    return {
      databaseId: String(row['database_id']),
      accountId: String(row['account_id']),
      workspaceId: String(row['workspace_id']),
      projectId: String(row['project_id']),
      deviceId: String(row['device_id']),
      schemaVersion: Number(row['schema_version']),
      createdAt: String(row['created_at']),
      updatedAt: String(row['updated_at']),
    };
  }

  public createCollection(rawInput: unknown): LocalCollection {
    const input = localCollectionInputSchema.parse(rawInput);
    const db = this.requireDb();
    const now = new Date().toISOString();
    try {
      this.statementCache
        .prepare(
          db,
          `INSERT INTO local_collections
             (id, name, slug, schema_definition, schema_version, conflict_strategy, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.id,
          input.name,
          input.slug,
          JSON.stringify(input.schemaDefinition),
          input.schemaVersion,
          input.conflictStrategy,
          now,
          now,
        );
    } catch (err) {
      throw new LocalStorageError(
        'CONSTRAINT_VIOLATION',
        'Failed to create local collection (duplicate ID/slug or constraint error).',
        { cause: err },
      );
    }
    return {
      id: input.id,
      name: input.name,
      slug: input.slug,
      schemaDefinition: input.schemaDefinition,
      schemaVersion: input.schemaVersion,
      conflictStrategy: input.conflictStrategy,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
  }

  public listCollections(): LocalCollection[] {
    const db = this.requireDb();
    const rows = this.statementCache
      .prepare(db, 'SELECT * FROM local_collections ORDER BY updated_at DESC, id ASC LIMIT ?')
      .all(DEFAULT_LOCAL_RESOURCE_LIMITS.maxQueryLimit) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row['id']),
      name: String(row['name']),
      slug: String(row['slug']),
      schemaDefinition: parseJsonObject(row['schema_definition']),
      schemaVersion: Number(row['schema_version']),
      conflictStrategy: String(row['conflict_strategy']) as LocalCollection['conflictStrategy'],
      createdAt: String(row['created_at']),
      updatedAt: String(row['updated_at']),
      archivedAt: row['archived_at'] ? String(row['archived_at']) : null,
    }));
  }

  public insertRecord(rawInput: unknown): LocalRecord {
    const input = localRecordInsertSchema.parse(rawInput);
    const db = this.requireDb();
    const now = new Date().toISOString();
    const serialized = JSON.stringify(input.payload);
    try {
      this.statementCache
        .prepare(
          db,
          `INSERT INTO local_records
             (id, collection_id, payload, local_revision, server_revision, schema_version, created_at, updated_at)
           VALUES (?, ?, ?, 1, 0, ?, ?, ?)`,
        )
        .run(input.id, input.collectionId, serialized, input.schemaVersion, now, now);
    } catch (err) {
      throw new LocalStorageError(
        'CONSTRAINT_VIOLATION',
        'Failed to insert local record (foreign key, duplicate ID, or size constraint).',
        { cause: err },
      );
    }
    return {
      id: input.id,
      collectionId: input.collectionId,
      payload: input.payload,
      localRevision: 1,
      serverRevision: 0,
      schemaVersion: input.schemaVersion,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      lastOperationId: null,
    };
  }

  public listRecords(collectionId: string, limit = 50, offset = 0): LocalRecord[] {
    const db = this.requireDb();
    const safeLimit = Math.max(
      1,
      Math.min(DEFAULT_LOCAL_RESOURCE_LIMITS.maxQueryLimit, Math.trunc(limit)),
    );
    const safeOffset = Math.max(0, Math.trunc(offset));
    const rows = this.statementCache
      .prepare(
        db,
        `SELECT * FROM local_records
         WHERE collection_id = ? AND deleted_at IS NULL
         ORDER BY updated_at DESC, id ASC
         LIMIT ? OFFSET ?`,
      )
      .all(collectionId, safeLimit, safeOffset) as Record<string, unknown>[];

    return rows.map((row) => ({
      id: String(row['id']),
      collectionId: String(row['collection_id']),
      payload: parseJsonObject(row['payload']),
      localRevision: Number(row['local_revision']),
      serverRevision: Number(row['server_revision']),
      schemaVersion: Number(row['schema_version']),
      createdAt: String(row['created_at']),
      updatedAt: String(row['updated_at']),
      deletedAt: row['deleted_at'] ? String(row['deleted_at']) : null,
      lastOperationId: row['last_operation_id'] ? String(row['last_operation_id']) : null,
    }));
  }

  public verifyIntegrity(mode: 'quick' | 'full' = 'quick'): IntegrityCheckResult {
    const db = this.requireDb();
    const pragmaSql = mode === 'full' ? 'PRAGMA integrity_check' : 'PRAGMA quick_check';
    const rows = db.prepare(pragmaSql).all() as Record<string, unknown>[];
    const firstVal = Object.values(rows[0] ?? {})[0];
    const okText = String(firstVal ?? '').toLowerCase() === 'ok';
    const fkRows = db.prepare('PRAGMA foreign_key_check').all();
    const result: IntegrityCheckResult = {
      mode,
      ok: okText && fkRows.length === 0,
      detail: okText ? 'ok' : String(firstVal ?? 'unknown'),
      foreignKeyIssues: fkRows.length,
      checkedAt: new Date().toISOString(),
    };
    this.lastIntegrityCheck = result;
    return result;
  }

  public inspectSchema(): LocalSchemaInfo {
    const db = this.requireDb();
    const tableRows = db
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name ASC`,
      )
      .all() as { name: string }[];

    const tables: LocalTableInfo[] = tableRows.map(({ name }) => {
      const colRows = db.prepare(`PRAGMA table_info("${name.replaceAll('"', '""')}")`).all() as {
        name: string;
        type: string;
        notnull: number;
        pk: number;
      }[];
      const idxRows = db.prepare(`PRAGMA index_list("${name.replaceAll('"', '""')}")`).all() as {
        name: string;
      }[];
      return {
        name,
        columns: colRows.map((c) => ({
          name: c.name,
          type: c.type,
          notNull: c.notnull === 1,
          primaryKey: c.pk > 0,
        })),
        indexes: idxRows.map((i) => i.name),
      };
    });

    const migRows = db
      .prepare('SELECT id, version, name, applied_at FROM local_migrations ORDER BY version ASC')
      .all() as { id: string; version: number; name: string; applied_at: string }[];
    const migrations: LocalMigrationRecord[] = migRows.map((m) => ({
      id: m.id,
      version: Number(m.version),
      name: m.name,
      appliedAt: m.applied_at,
    }));

    const versionRow = db.prepare('PRAGMA user_version').get() as
      { user_version?: number } | undefined;
    return {
      schemaVersion: Number(versionRow?.user_version ?? 0),
      tables,
      migrations,
    };
  }

  public getDiagnostics(): LocalDiagnosticsSnapshot {
    const db = this.requireDb();
    const colCount = Number(
      (
        this.statementCache.prepare(db, 'SELECT count(*) AS cnt FROM local_collections').get() as {
          cnt: number;
        }
      ).cnt,
    );
    const recCount = Number(
      (
        this.statementCache
          .prepare(db, 'SELECT count(*) AS cnt FROM local_records WHERE deleted_at IS NULL')
          .get() as { cnt: number }
      ).cnt,
    );
    const ver = Number(
      (
        this.statementCache.prepare(db, 'PRAGMA user_version').get() as
          { user_version?: number } | undefined
      )?.user_version ?? 0,
    );
    return {
      databaseId: this.databaseId,
      persistenceMode: this.persistenceMode,
      lifecycleState: this.lifecycle.getState(),
      schemaVersion: ver,
      collectionCount: colCount,
      recordCount: recCount,
      lastOperationDurationMs: this.lastOperationDurationMs,
      lastIntegrityCheck: this.lastIntegrityCheck,
      lastError: this.lastError,
    };
  }

  public createMutationStore(): DatabaseSync {
    return this.requireDb();
  }

  public close(): void {
    if (this.lifecycle.getState() === 'closed' || this.lifecycle.getState() === 'uninitialized') {
      return;
    }
    this.lifecycle.transition('closing');
    try {
      this.statementCache.clear();
      this.db?.close();
      this.db = null;
      this.lifecycle.transition('closed');
    } catch (err) {
      this.statementCache.clear();
      this.lifecycle.transition('failed');
      throw new LocalStorageError('DATABASE_OPEN_FAILED', 'Failed to close SQLite database.', {
        cause: err,
      });
    }
  }
}
