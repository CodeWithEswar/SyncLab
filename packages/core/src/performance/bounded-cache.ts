/**
 * Bounded, tenant-scoped LRU + optional TTL cache for non-authoritative derived data.
 * Never store durable pending operations, receipts, or authoritative records here (PERF-010..012).
 */

export type CacheFreshness = 'fresh' | 'stale' | 'expired' | 'miss';

export interface CacheScope {
  readonly accountId: string;
  readonly workspaceId: string;
  readonly projectId?: string | undefined;
}

export interface BoundedLruCacheOptions {
  readonly maxEntries: number;
  readonly maxBytes: number;
  /** Optional TTL in ms. Entries stay `fresh` until ttlMs, `stale` during staleWindowMs, then `expired`. */
  readonly ttlMs?: number | undefined;
  readonly staleWindowMs?: number | undefined;
  readonly clock?: (() => number) | undefined;
}

export interface CacheMetricsSnapshot {
  readonly entries: number;
  readonly maxEntries: number;
  readonly bytes: number;
  readonly maxBytes: number;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly invalidations: number;
}

interface CacheRecord<V> {
  readonly scopeKey: string;
  readonly value: V;
  readonly byteSize: number;
  readonly storedAtMs: number;
}

export function buildCacheScopePrefix(scope: CacheScope): string {
  const acct = encodeURIComponent(scope.accountId);
  const ws = encodeURIComponent(scope.workspaceId);
  if (scope.projectId !== undefined) {
    return `a:${acct}|w:${ws}|p:${encodeURIComponent(scope.projectId)}|`;
  }
  return `a:${acct}|w:${ws}|`;
}

/**
 * Map-backed LRU cache achieving O(1) lookup, insertion, and oldest-entry eviction.
 * Keys are always prefixed with the caller's tenant scope to prevent cross-account leakage.
 */
export class BoundedLruCache<V> {
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly ttlMs: number | undefined;
  private readonly staleWindowMs: number;
  private readonly clock: () => number;

  private readonly store = new Map<string, CacheRecord<V>>();
  private totalBytes = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private invalidations = 0;

  constructor(options: BoundedLruCacheOptions) {
    if (!Number.isInteger(options.maxEntries) || options.maxEntries < 1) {
      throw new RangeError('maxEntries must be a positive integer.');
    }
    if (!Number.isFinite(options.maxBytes) || options.maxBytes < 1) {
      throw new RangeError('maxBytes must be a positive number.');
    }
    if (options.ttlMs !== undefined && (!Number.isFinite(options.ttlMs) || options.ttlMs < 0)) {
      throw new RangeError('ttlMs must be a non-negative number.');
    }
    this.maxEntries = options.maxEntries;
    this.maxBytes = options.maxBytes;
    this.ttlMs = options.ttlMs;
    this.staleWindowMs = Math.max(0, options.staleWindowMs ?? 0);
    this.clock = options.clock ?? Date.now;
  }

  private fullKey(scope: CacheScope, rawKey: string): string {
    return `${buildCacheScopePrefix(scope)}${rawKey}`;
  }

  public getWithFreshness(
    scope: CacheScope,
    rawKey: string,
  ): { readonly value: V | undefined; readonly freshness: CacheFreshness } {
    const key = this.fullKey(scope, rawKey);
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return { value: undefined, freshness: 'miss' };
    }

    const ageMs = Math.max(0, this.clock() - entry.storedAtMs);
    let freshness: CacheFreshness = 'fresh';
    if (this.ttlMs !== undefined) {
      if (ageMs > this.ttlMs + this.staleWindowMs) {
        this.deleteInternal(key, entry);
        this.misses += 1;
        return { value: undefined, freshness: 'expired' };
      }
      if (ageMs > this.ttlMs) {
        freshness = 'stale';
      }
    }

    // Refresh recency in O(1) by moving to the tail of the Map insertion order.
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return { value: entry.value, freshness };
  }

  public get(scope: CacheScope, rawKey: string): V | undefined {
    return this.getWithFreshness(scope, rawKey).value;
  }

  public set(scope: CacheScope, rawKey: string, value: V, byteSize: number): boolean {
    if (!Number.isFinite(byteSize) || byteSize < 0) {
      throw new RangeError('byteSize must be a non-negative finite number.');
    }
    // Single item larger than cache byte budget is skipped rather than thrashing existing entries.
    if (byteSize > this.maxBytes) {
      return false;
    }

    const scopeKey = buildCacheScopePrefix(scope);
    const key = `${scopeKey}${rawKey}`;
    const existing = this.store.get(key);
    if (existing) {
      this.deleteInternal(key, existing);
    }

    while (
      this.store.size >= this.maxEntries ||
      (this.store.size > 0 && this.totalBytes + byteSize > this.maxBytes)
    ) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.store.get(oldestKey);
      if (oldest) {
        this.deleteInternal(oldestKey, oldest);
        this.evictions += 1;
      } else {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      scopeKey,
      value,
      byteSize,
      storedAtMs: this.clock(),
    });
    this.totalBytes += byteSize;
    return true;
  }

  public invalidate(scope: CacheScope, rawKey: string): boolean {
    const key = this.fullKey(scope, rawKey);
    const existing = this.store.get(key);
    if (!existing) return false;
    this.deleteInternal(key, existing);
    this.invalidations += 1;
    return true;
  }

  public invalidateByScope(scope: CacheScope): number {
    const prefix = buildCacheScopePrefix(scope);
    let removed = 0;
    for (const [key, entry] of this.store) {
      if (entry.scopeKey.startsWith(prefix)) {
        this.deleteInternal(key, entry);
        removed += 1;
      }
    }
    this.invalidations += removed;
    return removed;
  }

  public clear(): void {
    const count = this.store.size;
    this.store.clear();
    this.totalBytes = 0;
    this.invalidations += count;
  }

  public getMetrics(): CacheMetricsSnapshot {
    return {
      entries: this.store.size,
      maxEntries: this.maxEntries,
      bytes: this.totalBytes,
      maxBytes: this.maxBytes,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      invalidations: this.invalidations,
    };
  }

  private deleteInternal(key: string, entry: CacheRecord<V>): void {
    this.store.delete(key);
    this.totalBytes = Math.max(0, this.totalBytes - entry.byteSize);
  }
}

export interface CachePolicyDefinition {
  readonly id: string;
  readonly purpose: string;
  readonly scope: string;
  readonly maxEntries: number;
  readonly maxBytes: number | null;
  readonly freshnessPolicy: string;
  readonly invalidationTriggers: readonly string[];
  readonly durableSourceOfTruth: string;
}

/**
 * Authoritative registry of SyncLab cache policies (no duplicate universal cache).
 */
export const CACHE_POLICY_REGISTRY: readonly CachePolicyDefinition[] = [
  {
    id: 'sqlite-prepared-statements',
    purpose: 'Per-connection prepared SQL statement reuse in NodeSqliteAdapter / MutationStore',
    scope: 'Single DatabaseSync handle (account + workspace + project + device)',
    maxEntries: 64,
    maxBytes: null,
    freshnessPolicy: 'Valid for connection lifetime; cleared immediately on close()',
    invalidationTriggers: ['adapter.close()', 'schema migration'],
    durableSourceOfTruth: 'SQLite schema & connection handle',
  },
  {
    id: 'tanstack-query-remote',
    purpose: 'Remote workspace/project metadata and read projections',
    scope: 'Account + workspace + project query key prefix',
    maxEntries: 250,
    maxBytes: null,
    freshnessPolicy: 'Explicit staleTime + background GC',
    invalidationTriggers: ['sign-out', 'account switch', 'scoped mutation commit'],
    durableSourceOfTruth: 'Supabase PostgreSQL via Fastify API',
  },
  {
    id: 'derived-computation-lru',
    purpose: 'Bounded LRU+TTL cache for expensive derived diffs, summaries, or projections',
    scope: 'Account + workspace (+ optional project) encoded key prefix',
    maxEntries: 256,
    maxBytes: 4 * 1024 * 1024,
    freshnessPolicy: 'TTL fresh -> stale window -> expired eviction',
    invalidationTriggers: ['local commit', 'remote change applied', 'workspace switch', 'sign-out'],
    durableSourceOfTruth: 'Local SQLite / authoritative API',
  },
  {
    id: 'replay-snapshot-window',
    purpose: 'Bounded window of verified Time Machine reconstruction snapshots',
    scope: 'Simulation run ID + manifest hash',
    maxEntries: 32,
    maxBytes: 8 * 1024 * 1024,
    freshnessPolicy: 'Immutable per checksum; LRU evicted on overflow',
    invalidationTriggers: ['run close', 'manifest mismatch'],
    durableSourceOfTruth: 'Recorded immutable replay manifest & events',
  },
] as const;
