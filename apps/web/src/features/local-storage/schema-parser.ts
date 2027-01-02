import type { LocalMigration } from '@synclab/sqlite-adapter';

export type LocalTableCategory =
  | 'Core & metadata'
  | 'Records & datasets'
  | 'Queues & sync'
  | 'Conflicts & CRDT'
  | 'Recovery & consistency'
  | 'Devices & simulation';

export interface ParsedColumnDef {
  readonly name: string;
  readonly type: string;
  readonly notNull: boolean;
  readonly primaryKey: boolean;
  readonly unique: boolean;
  readonly defaultValue: string | null;
  readonly references: string | null;
}

export interface ParsedIndexDef {
  readonly name: string;
  readonly tableName: string;
  readonly unique: boolean;
  readonly sql: string;
}

export interface ParsedTableDef {
  readonly name: string;
  readonly category: LocalTableCategory;
  readonly introducedInVersion: number;
  readonly migrationId: string;
  readonly columns: readonly ParsedColumnDef[];
  readonly indexes: readonly ParsedIndexDef[];
  readonly foreignKeys: readonly string[];
  readonly sql: string;
  readonly isInternal: boolean;
}

const INTERNAL_SENSITIVE_TABLES = new Set<string>([
  'local_fencing_state',
  'local_leases',
  'local_encryption_config',
]);

function categorizeTable(name: string): LocalTableCategory {
  if (name === 'local_migrations' || name === 'local_metadata' || name === 'local_sequence_state') {
    return 'Core & metadata';
  }
  if (
    name.includes('collection') ||
    name.includes('record') ||
    name.includes('dataset') ||
    name.includes('inventory') ||
    name.includes('journal_entries') ||
    name.includes('journal_transactions') ||
    name.includes('bulk_job')
  ) {
    return 'Records & datasets';
  }
  if (
    name.includes('outbox') ||
    name.includes('inbox') ||
    name.includes('lease') ||
    name.includes('fencing') ||
    name.includes('queue') ||
    name.includes('receipt') ||
    name.includes('checkpoint')
  ) {
    return 'Queues & sync';
  }
  if (name.includes('conflict') || name.includes('resolution') || name.includes('crdt')) {
    return 'Conflicts & CRDT';
  }
  if (
    name.includes('recovery') ||
    name.includes('execution') ||
    name.includes('journal') ||
    name.includes('consistency') ||
    name.includes('reconciliation') ||
    name.includes('snapshot') ||
    name.includes('clock') ||
    name.includes('causal')
  ) {
    return 'Recovery & consistency';
  }
  return 'Devices & simulation';
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let start = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "'" && input[i - 1] !== '\\') {
      inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const piece = input.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
    }
  }
  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseColumnLine(rawLine: string): {
  readonly column?: ParsedColumnDef;
  readonly foreignKey?: string;
} {
  const line = rawLine.replace(/\s+/g, ' ').trim();
  if (!line) return {};

  if (/^(UNIQUE|PRIMARY\s+KEY|CHECK|CONSTRAINT)\b/i.test(line)) {
    return {};
  }
  if (/^FOREIGN\s+KEY\b/i.test(line)) {
    return { foreignKey: line };
  }

  const match = /^([a-zA-Z_][a-zA-Z0-9_]*)\s+([a-zA-Z]+(?:\s*\([^)]*\))?)\s*(.*)$/.exec(line);
  if (!match) return {};
  const colName = match[1] ?? '';
  const colType = (match[2] ?? 'TEXT').toUpperCase();
  const rest = match[3] ?? '';

  const defaultMatch = /\bDEFAULT\s+('(?:''|[^'])*'|[a-zA-Z0-9_.-]+|\([^)]*\))/i.exec(rest);
  const refMatch = /\bREFERENCES\s+([a-zA-Z_][a-zA-Z0-9_]*\s*\([^)]*\))/i.exec(rest);
  const references = refMatch?.[1] ?? null;

  return {
    column: {
      name: colName,
      type: colType,
      notNull: /\bNOT\s+NULL\b/i.test(rest),
      primaryKey: /\bPRIMARY\s+KEY\b/i.test(rest),
      unique: /\bUNIQUE\b/i.test(rest),
      defaultValue: defaultMatch?.[1] ?? null,
      references,
    },
    ...(references ? { foreignKey: `${colName} -> ${references}` } : {}),
  };
}

/**
 * Replays the authoritative `LOCAL_MIGRATIONS` DDL statements in order to build
 * an exact, zero-duplication model of the expected v19 SQLite schema.
 * Handles `CREATE TABLE`, `DROP TABLE`, `ALTER TABLE ... RENAME TO`,
 * `ALTER TABLE ... ADD COLUMN`, and `CREATE [UNIQUE] INDEX`.
 */
export function parseLocalMigrationsSchema(
  migrations: readonly LocalMigration[],
): readonly ParsedTableDef[] {
  const tables = new Map<
    string,
    {
      name: string;
      introducedInVersion: number;
      migrationId: string;
      columns: ParsedColumnDef[];
      indexes: ParsedIndexDef[];
      foreignKeys: string[];
      sqlParts: string[];
    }
  >();

  for (const mig of migrations) {
    // Strip single-line SQL comments before splitting statements.
    const cleaned = mig.sql.replace(/--[^\n]*/g, '');
    const statements = cleaned
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      const createTableMatch =
        /^CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)$/i.exec(
          stmt,
        );
      if (createTableMatch) {
        const tableName = createTableMatch[1] ?? '';
        const body = createTableMatch[2] ?? '';
        const cols: ParsedColumnDef[] = [];
        const fks: string[] = [];
        for (const piece of splitTopLevelCommas(body)) {
          const parsed = parseColumnLine(piece);
          if (parsed.column) cols.push(parsed.column);
          if (parsed.foreignKey) fks.push(parsed.foreignKey);
        }
        tables.set(tableName, {
          name: tableName,
          introducedInVersion: mig.version,
          migrationId: mig.id,
          columns: cols,
          indexes: [],
          foreignKeys: fks,
          sqlParts: [`${stmt};`],
        });
        continue;
      }

      const dropMatch = /^DROP\s+TABLE(?:\s+IF\s+EXISTS)?\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i.exec(stmt);
      if (dropMatch) {
        const tableName = dropMatch[1] ?? '';
        tables.delete(tableName);
        continue;
      }

      const renameMatch =
        /^ALTER\s+TABLE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+RENAME\s+TO\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i.exec(
          stmt,
        );
      if (renameMatch) {
        const oldName = renameMatch[1] ?? '';
        const newName = renameMatch[2] ?? '';
        const entry = tables.get(oldName);
        if (entry) {
          tables.delete(oldName);
          tables.set(newName, { ...entry, name: newName });
        }
        continue;
      }

      const addColMatch =
        /^ALTER\s+TABLE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+ADD\s+COLUMN\s+([\s\S]+)$/i.exec(stmt);
      if (addColMatch) {
        const tableName = addColMatch[1] ?? '';
        const colDef = addColMatch[2] ?? '';
        const entry = tables.get(tableName);
        if (entry) {
          const parsed = parseColumnLine(colDef);
          if (parsed.column) entry.columns.push(parsed.column);
          if (parsed.foreignKey) entry.foreignKeys.push(parsed.foreignKey);
          entry.sqlParts.push(`${stmt};`);
        }
        continue;
      }

      const idxMatch =
        /^CREATE\s+(UNIQUE\s+)?INDEX(?:\s+IF\s+NOT\s+EXISTS)?\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+ON\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/i.exec(
          stmt,
        );
      if (idxMatch) {
        const isUnique = Boolean(idxMatch[1]);
        const idxName = idxMatch[2] ?? '';
        const tableName = idxMatch[3] ?? '';
        const entry = tables.get(tableName);
        if (entry) {
          entry.indexes = entry.indexes.filter((i) => i.name !== idxName);
          entry.indexes.push({
            name: idxName,
            tableName,
            unique: isUnique,
            sql: `${stmt};`,
          });
          entry.sqlParts.push(`${stmt};`);
        }
      }
    }
  }

  return [...tables.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({
      name: t.name,
      category: categorizeTable(t.name),
      introducedInVersion: t.introducedInVersion,
      migrationId: t.migrationId,
      columns: t.columns,
      indexes: t.indexes,
      foreignKeys: t.foreignKeys,
      sql: t.sqlParts.join('\n\n'),
      isInternal: INTERNAL_SENSITIVE_TABLES.has(t.name),
    }));
}

export function formatReadableBytes(bytes: number | null): string {
  if (bytes === null || Number.isNaN(bytes)) return 'Unavailable';
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  const mib = kib / 1024;
  if (mib < 1024) return `${mib.toFixed(1)} MiB`;
  const gib = mib / 1024;
  return `${gib.toFixed(1)} GiB`;
}

export function computeUtilizationPercent(
  usageBytes: number | null,
  quotaBytes: number | null,
): number | null {
  if (usageBytes === null || quotaBytes === null || quotaBytes <= 0) return null;
  const pct = (usageBytes / quotaBytes) * 100;
  return Math.min(100, Math.max(0, Math.round(pct * 100) / 100));
}

export async function requestPersistentStoragePermission(): Promise<
  'granted' | 'denied' | 'unsupported'
> {
  if (
    typeof globalThis === 'undefined' ||
    !('navigator' in globalThis) ||
    typeof globalThis.navigator.storage?.persist !== 'function'
  ) {
    return 'unsupported';
  }
  try {
    const granted = await globalThis.navigator.storage.persist();
    return granted ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}
