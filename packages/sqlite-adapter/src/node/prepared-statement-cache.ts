import type { DatabaseSync, StatementSync } from 'node:sqlite';

export interface StatementCacheMetrics {
  readonly entries: number;
  readonly maxEntries: number;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
}

/**
 * Bounded O(1) Map-LRU prepared-statement cache scoped to a single `DatabaseSync` handle.
 * Must be cleared immediately when the owning connection closes or migrates (PERF-010, PERF-014).
 */
export class BoundedStatementCache {
  private readonly cache = new Map<string, StatementSync>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(private readonly maxEntries = 64) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1) {
      throw new RangeError('maxEntries must be a positive integer.');
    }
  }

  public prepare(db: DatabaseSync, sql: string): StatementSync {
    const existing = this.cache.get(sql);
    if (existing) {
      this.hits += 1;
      // Refresh LRU position in O(1).
      this.cache.delete(sql);
      this.cache.set(sql, existing);
      return existing;
    }

    this.misses += 1;
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
        this.evictions += 1;
      }
    }

    const stmt = db.prepare(sql);
    this.cache.set(sql, stmt);
    return stmt;
  }

  public clear(): void {
    this.cache.clear();
  }

  public getMetrics(): StatementCacheMetrics {
    return {
      entries: this.cache.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
    };
  }
}
