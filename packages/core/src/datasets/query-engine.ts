import { DATASET_LIMITS, type DatasetRecord, type DatasetStatisticsSnapshot } from './contracts.js';

export type FilterOperator = 'eq' | 'neq' | 'contains' | 'gt' | 'lt';

export interface RecordFilterClause {
  readonly field: string;
  readonly op: FilterOperator;
  readonly value: string | number | boolean;
}

export interface RecordQueryRequest {
  readonly search?: string;
  readonly filter?: RecordFilterClause;
  readonly sortField?: string;
  readonly sortDir?: 'asc' | 'desc';
  readonly syncState?: DatasetRecord['syncState'];
  readonly includeTombstones?: boolean;
  readonly cursor?: string | null;
  readonly pageSize?: number;
  readonly allowedFields: readonly string[];
}

export interface RecordQueryResult {
  readonly items: readonly DatasetRecord[];
  readonly totalMatched: number;
  readonly nextCursor: string | null;
  readonly pageSize: number;
}

/**
 * Bounded, allowlist-filtered, cursor-paginated record query engine (`DATA-032`).
 * Never accepts arbitrary SQL or untrusted expressions.
 */
export function queryDatasetRecords(
  records: readonly DatasetRecord[],
  req: RecordQueryRequest,
): RecordQueryResult {
  const allowed = new Set(req.allowedFields);
  const pageSize = Math.max(1, Math.min(req.pageSize ?? 50, DATASET_LIMITS.maxQueryPageSize));
  const searchLower = req.search?.trim().toLowerCase() ?? '';

  let filtered = records.filter((rec) => {
    if (!req.includeTombstones && rec.deletedAt !== null) return false;
    if (req.syncState && rec.syncState !== req.syncState) return false;

    if (req.filter && allowed.has(req.filter.field)) {
      const actual = rec.payload[req.filter.field];
      const expected = req.filter.value;
      switch (req.filter.op) {
        case 'eq':
          if (actual !== expected) return false;
          break;
        case 'neq':
          if (actual === expected) return false;
          break;
        case 'contains':
          if (
            !String(actual ?? '')
              .toLowerCase()
              .includes(String(expected).toLowerCase())
          ) {
            return false;
          }
          break;
        case 'gt':
          if (typeof actual !== 'number' || typeof expected !== 'number' || !(actual > expected)) {
            return false;
          }
          break;
        case 'lt':
          if (typeof actual !== 'number' || typeof expected !== 'number' || !(actual < expected)) {
            return false;
          }
          break;
      }
    }

    if (searchLower.length > 0) {
      const hay = Object.entries(rec.payload)
        .filter(([k]) => allowed.has(k))
        .map(([, v]) => String(v ?? ''))
        .join(' ')
        .toLowerCase();
      if (!hay.includes(searchLower) && !rec.recordId.toLowerCase().includes(searchLower)) {
        return false;
      }
    }

    return true;
  });

  const sortField = req.sortField && allowed.has(req.sortField) ? req.sortField : null;
  const dir = req.sortDir === 'desc' ? -1 : 1;
  filtered = [...filtered].sort((a, b) => {
    if (sortField) {
      const av = String(a.payload[sortField] ?? '');
      const bv = String(b.payload[sortField] ?? '');
      const cmp = av.localeCompare(bv);
      if (cmp !== 0) return cmp * dir;
    }
    return a.recordId.localeCompare(b.recordId) * dir;
  });

  const totalMatched = filtered.length;
  let startIndex = 0;
  if (req.cursor) {
    const idx = filtered.findIndex((r) => r.recordId === req.cursor);
    if (idx >= 0) startIndex = idx + 1;
  }

  const page = filtered.slice(startIndex, startIndex + pageSize);
  const hasMore = startIndex + pageSize < totalMatched;
  const lastItem = page[page.length - 1];
  const nextCursor = hasMore && lastItem ? lastItem.recordId : null;

  return { items: page, totalMatched, nextCursor, pageSize };
}

/**
 * Computes real observed dataset statistics without fabricating health scores (`DATA-031`).
 */
export function computeDatasetStatistics(input: {
  readonly scope: 'local' | 'authoritative';
  readonly records: readonly DatasetRecord[];
  readonly pendingOperations: number;
  readonly rejectedOperations: number;
  readonly unresolvedConflicts: number;
  readonly schemaVersion: number;
  readonly lastSyncObservedAt: string | null;
}): DatasetStatisticsSnapshot {
  const encoder = new TextEncoder();
  let activeRecords = 0;
  let tombstonedRecords = 0;
  let estimatedPayloadBytes = 0;

  for (const r of input.records) {
    if (r.deletedAt !== null) tombstonedRecords += 1;
    else activeRecords += 1;
    estimatedPayloadBytes += encoder.encode(JSON.stringify(r.payload)).byteLength;
  }

  return {
    scope: input.scope,
    totalRecords: input.records.length,
    activeRecords,
    tombstonedRecords,
    pendingOperations: input.pendingOperations,
    rejectedOperations: input.rejectedOperations,
    unresolvedConflicts: input.unresolvedConflicts,
    schemaVersion: input.schemaVersion,
    estimatedPayloadBytes,
    lastSyncObservedAt: input.lastSyncObservedAt,
  };
}
