import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { LocalStorageError, type PersistenceMode } from '@synclab/storage-contracts';
import { LOCAL_MIGRATIONS, LOCAL_SCHEMA_VERSION } from '../migrations/registry.js';

export interface BrowserOpenOptions {
  readonly databaseId: string;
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

/**
 * Browser SQLite WASM opener designed to execute inside a dedicated Web Worker.
 * Uses `opfs-sahpool` VFS when available so durable OPFS persistence works
 * WITHOUT requiring global COOP/COEP headers that can break Google OAuth flows (ADR-0026).
 */
export async function initializeBrowserSqlite(
  options: BrowserOpenOptions,
): Promise<BrowserSqliteOpenResult> {
  if (!/^synclab-(?:acct|guest)-[a-f0-9]{16}$/.test(options.databaseId)) {
    throw new LocalStorageError('DATABASE_SCOPE_MISMATCH', 'Invalid derived database identifier.');
  }

  let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>;
  try {
    sqlite3 = await sqlite3InitModule();
  } catch (err) {
    throw new LocalStorageError(
      'WASM_INITIALIZATION_FAILED',
      'SQLite WebAssembly module failed to initialize in this environment.',
      { cause: err },
    );
  }

  let db: { exec(sql: string): unknown; selectValue(sql: string): unknown; close(): void } | null =
    null;
  let persistenceMode: PersistenceMode = 'opfs';
  let poolUtilActive = false;

  try {
    if (typeof sqlite3.installOpfsSAHPoolVfs === 'function') {
      const poolUtil = await sqlite3.installOpfsSAHPoolVfs({
        name: 'opfs-sahpool-synclab',
        initialCapacity: 6,
        clearOnInit: false,
      });
      poolUtilActive = true;
      db = new poolUtil.OpfsSAHPoolDb(`/${options.databaseId}.sqlite3`);
      persistenceMode = 'opfs';
    } else if (options.allowMemoryFallback) {
      db = new sqlite3.oo1.DB(':memory:', 'ct');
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
        db.exec(`PRAGMA user_version = ${mig.version};`);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw new LocalStorageError(
          'MIGRATION_FAILED',
          `Local migration ${mig.id} failed and rolled back.`,
          { cause: err },
        );
      }
    }

    return {
      persistenceMode,
      schemaVersion: LOCAL_SCHEMA_VERSION,
      poolUtilActive,
    };
  } catch (err) {
    if (err instanceof LocalStorageError) throw err;
    throw new LocalStorageError('DATABASE_OPEN_FAILED', 'Unable to open browser SQLite database.', {
      cause: err,
    });
  } finally {
    db?.close();
  }
}
