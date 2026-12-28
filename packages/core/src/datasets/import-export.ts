import {
  DATASET_LIMITS,
  FORBIDDEN_PROTOTYPE_KEYS,
  type CollectionSchemaV1,
  type ImportDuplicatePolicy,
  type ValidationIssue,
} from './contracts.js';
import { validateRecordAgainstSchema } from './schema-registry.js';

const FORMULA_INJECTION_PREFIX = /^[=+\-@\t\r]/;
const SERVER_CONTROLLED_KEYS = new Set([
  'serverRevision',
  'server_revision',
  'receiptId',
  'receipt_id',
  'auditEvents',
  'audit_events',
]);

export interface CsvParseResult {
  readonly ok: boolean;
  readonly headers: readonly string[];
  readonly rows: readonly Record<string, string>[];
  readonly issues: readonly ValidationIssue[];
}

/**
 * RFC 4180 state-machine CSV parser handling quoted fields, escaped quotes (`""`),
 * embedded commas, and multiline cells without naive `split(',')` (`DATA-022`).
 */
export function parseCsvSafe(
  input: string,
  maxRows = DATASET_LIMITS.maxImportRows,
): CsvParseResult {
  const bytes = new TextEncoder().encode(input).byteLength;
  if (bytes > DATASET_LIMITS.maxImportFileBytes) {
    return {
      ok: false,
      headers: [],
      rows: [],
      issues: [
        {
          path: 'file',
          code: 'IMPORT_FILE_TOO_LARGE',
          message: `CSV size (${bytes} B) exceeds limit (${DATASET_LIMITS.maxImportFileBytes} B).`,
        },
      ],
    };
  }

  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i] ?? '';
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      row.push(cell);
      records.push(row);
      row = [];
      cell = '';
      if (records.length > maxRows + 1) {
        return {
          ok: false,
          headers: [],
          rows: [],
          issues: [
            {
              path: 'rows',
              code: 'IMPORT_ROW_LIMIT_EXCEEDED',
              message: `CSV row count exceeds limit of ${maxRows}.`,
            },
          ],
        };
      }
    } else if (ch === '\n') {
      row.push(cell);
      records.push(row);
      row = [];
      cell = '';
      if (records.length > maxRows + 1) {
        return {
          ok: false,
          headers: [],
          rows: [],
          issues: [
            {
              path: 'rows',
              code: 'IMPORT_ROW_LIMIT_EXCEEDED',
              message: `CSV row count exceeds limit of ${maxRows}.`,
            },
          ],
        };
      }
    } else {
      cell += ch;
    }
  }

  if (inQuotes) {
    return {
      ok: false,
      headers: [],
      rows: [],
      issues: [
        {
          path: 'file',
          code: 'UNTERMINATED_CSV_QUOTE',
          message: 'CSV contains an unterminated quoted field.',
        },
      ],
    };
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    records.push(row);
  }

  const nonEmpty = records.filter((r) => !(r.length === 1 && r[0] === ''));
  if (nonEmpty.length === 0) {
    return { ok: true, headers: [], rows: [], issues: [] };
  }

  const firstRow = nonEmpty[0] ?? [];
  const headers = firstRow.map((h) => h.trim());
  const issues: ValidationIssue[] = [];
  for (const header of headers) {
    if (FORBIDDEN_PROTOTYPE_KEYS.has(header)) {
      issues.push({
        path: `header.${header}`,
        code: 'PROTOTYPE_KEY_FORBIDDEN',
        message: `Forbidden CSV header "${header}".`,
      });
    }
  }
  if (issues.length > 0) {
    return { ok: false, headers, rows: [], issues };
  }

  const rows: Record<string, string>[] = [];
  for (let r = 1; r < nonEmpty.length; r += 1) {
    const raw = nonEmpty[r] ?? [];
    if (raw.length !== headers.length) {
      issues.push({
        path: `rows[${r - 1}]`,
        code: 'CSV_COLUMN_COUNT_MISMATCH',
        message: `Expected ${headers.length} columns, found ${raw.length}.`,
      });
      continue;
    }
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const header = headers[c];
      if (header !== undefined) {
        obj[header] = raw[c] ?? '';
      }
    }
    rows.push(obj);
  }

  return { ok: issues.length === 0, headers, rows, issues };
}

export interface JsonImportValidationResult {
  readonly ok: boolean;
  readonly validRecords: readonly Record<string, unknown>[];
  readonly strippedServerFields: number;
  readonly issues: readonly ValidationIssue[];
  readonly duplicatePolicy: ImportDuplicatePolicy;
}

/**
 * Validates versioned JSON dataset imports against schema, payload quotas, prototype-key
 * blocking, and strips untrusted server-controlled metadata (`DATA-022`).
 */
export function validateJsonImport(input: {
  readonly rawJson: string;
  readonly schema: CollectionSchemaV1;
  readonly duplicatePolicy: ImportDuplicatePolicy;
}): JsonImportValidationResult {
  const bytes = new TextEncoder().encode(input.rawJson).byteLength;
  if (bytes > DATASET_LIMITS.maxImportFileBytes) {
    return {
      ok: false,
      validRecords: [],
      strippedServerFields: 0,
      duplicatePolicy: input.duplicatePolicy,
      issues: [
        {
          path: 'file',
          code: 'IMPORT_FILE_TOO_LARGE',
          message: `JSON size (${bytes} B) exceeds limit (${DATASET_LIMITS.maxImportFileBytes} B).`,
        },
      ],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input.rawJson);
  } catch {
    return {
      ok: false,
      validRecords: [],
      strippedServerFields: 0,
      duplicatePolicy: input.duplicatePolicy,
      issues: [{ path: 'file', code: 'MALFORMED_JSON', message: 'Invalid JSON syntax.' }],
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      validRecords: [],
      strippedServerFields: 0,
      duplicatePolicy: input.duplicatePolicy,
      issues: [
        { path: '', code: 'INVALID_IMPORT_ENVELOPE', message: 'Expected JSON object envelope.' },
      ],
    };
  }

  const envelope = parsed as Record<string, unknown>;
  if (envelope['formatVersion'] !== 1) {
    return {
      ok: false,
      validRecords: [],
      strippedServerFields: 0,
      duplicatePolicy: input.duplicatePolicy,
      issues: [
        {
          path: 'formatVersion',
          code: 'UNSUPPORTED_FORMAT_VERSION',
          message: 'Import envelope formatVersion must equal 1.',
        },
      ],
    };
  }

  const items = envelope['records'];
  if (!Array.isArray(items)) {
    return {
      ok: false,
      validRecords: [],
      strippedServerFields: 0,
      duplicatePolicy: input.duplicatePolicy,
      issues: [
        { path: 'records', code: 'RECORDS_ARRAY_REQUIRED', message: 'Expected records array.' },
      ],
    };
  }

  if (items.length > DATASET_LIMITS.maxImportRows) {
    return {
      ok: false,
      validRecords: [],
      strippedServerFields: 0,
      duplicatePolicy: input.duplicatePolicy,
      issues: [
        {
          path: 'records',
          code: 'IMPORT_ROW_LIMIT_EXCEEDED',
          message: `Record count (${items.length}) exceeds limit (${DATASET_LIMITS.maxImportRows}).`,
        },
      ],
    };
  }

  const validRecords: Record<string, unknown>[] = [];
  const issues: ValidationIssue[] = [];
  let strippedServerFields = 0;

  for (let i = 0; i < items.length; i += 1) {
    const raw = items[i];
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push({
        path: `records[${i}]`,
        code: 'INVALID_RECORD',
        message: 'Record entry must be a plain object.',
      });
      continue;
    }

    const cleaned: Record<string, unknown> = {};
    let hadProtoKey = false;
    for (const key of Object.keys(raw as Record<string, unknown>)) {
      if (FORBIDDEN_PROTOTYPE_KEYS.has(key)) {
        hadProtoKey = true;
        issues.push({
          path: `records[${i}].${key}`,
          code: 'PROTOTYPE_KEY_FORBIDDEN',
          message: `Forbidden key "${key}" rejected.`,
        });
        continue;
      }
      if (SERVER_CONTROLLED_KEYS.has(key)) {
        strippedServerFields += 1;
        continue;
      }
      cleaned[key] = (raw as Record<string, unknown>)[key];
    }

    if (hadProtoKey) continue;

    const validation = validateRecordAgainstSchema(input.schema, cleaned, {
      allowUnknownFields: false,
    });
    if (!validation.valid) {
      for (const issue of validation.issues) {
        issues.push({
          path: `records[${i}].${issue.path}`,
          code: issue.code,
          message: issue.message,
        });
      }
    } else {
      validRecords.push(cleaned);
    }
  }

  return {
    ok: issues.length === 0,
    validRecords,
    strippedServerFields,
    issues,
    duplicatePolicy: input.duplicatePolicy,
  };
}

/**
 * Neutralizes CSV spreadsheet formula injection by prefixing risky leading characters (`DATA-023`).
 */
export function neutralizeCsvCell(raw: unknown): string {
  const str =
    raw === null || raw === undefined
      ? ''
      : typeof raw === 'object'
        ? JSON.stringify(raw)
        : String(raw);
  const safe = FORMULA_INJECTION_PREFIX.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Serializes authorized selected fields into formula-injection-safe RFC 4180 CSV (`DATA-023`).
 */
export function exportRecordsToCsv(
  records: readonly Readonly<Record<string, unknown>>[],
  selectedFields: readonly string[],
): string {
  const headerLine = selectedFields.map((f) => neutralizeCsvCell(f)).join(',');
  const dataLines = records.map((rec) =>
    selectedFields.map((field) => neutralizeCsvCell(rec[field])).join(','),
  );
  return [headerLine, ...dataLines].join('\n');
}
