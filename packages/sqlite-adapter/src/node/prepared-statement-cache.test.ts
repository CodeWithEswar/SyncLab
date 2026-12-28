import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { BoundedStatementCache } from './prepared-statement-cache.js';

describe('Phase 37 — BoundedStatementCache & NodeSqliteAdapter integration', () => {
  it('reuses statements, tracks hits/misses, evicts LRU beyond capacity, and clears on close', () => {
    const adapter = new NodeSqliteAdapter({
      scope: {
        accountId: '00000000-0000-4000-8000-000000000001',
        workspaceId: '00000000-0000-4000-8000-000000000002',
        projectId: '00000000-0000-4000-8000-000000000003',
        deviceId: '00000000-0000-4000-8000-000000000004',
        isGuest: false,
      },
      mode: 'memory',
    });
    adapter.open();

    adapter.createCollection({
      id: 'col-perf',
      name: 'Perf',
      slug: 'perf',
    });

    adapter.transaction(() => {
      for (let i = 0; i < 5; i++) {
        adapter.insertRecord({
          id: `rec-${i}`,
          collectionId: 'col-perf',
          payload: { index: i },
        });
      }
    });

    expect(adapter.listRecords('col-perf')).toHaveLength(5);
    expect(adapter.listRecords('col-perf')).toHaveLength(5);

    const metrics = adapter.getStatementCacheMetrics();
    expect(metrics.misses).toBeGreaterThanOrEqual(2);
    expect(metrics.hits).toBeGreaterThanOrEqual(5);
    expect(metrics.entries).toBeLessThanOrEqual(metrics.maxEntries);

    adapter.close();
    expect(adapter.getStatementCacheMetrics().entries).toBe(0);
  });

  it('evicts oldest entry when maxEntries is exceeded', () => {
    const cache = new BoundedStatementCache(2);
    const fakeStmt = {} as StatementSync;
    let calls = 0;
    const fakeDb = {
      prepare: () => {
        calls += 1;
        return fakeStmt;
      },
    } as unknown as DatabaseSync;

    cache.prepare(fakeDb, 'SELECT 1');
    cache.prepare(fakeDb, 'SELECT 2');
    cache.prepare(fakeDb, 'SELECT 1'); // Refresh SELECT 1
    cache.prepare(fakeDb, 'SELECT 3'); // Evicts SELECT 2

    expect(calls).toBe(3);
    expect(cache.getMetrics().evictions).toBe(1);
    expect(cache.getMetrics().entries).toBe(2);
  });
});
