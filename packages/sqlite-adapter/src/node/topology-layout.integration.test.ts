import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteTopologyStore } from './node-topology-store.js';

const WS = '00000000-0000-4000-8000-000000000001';
const PROJ = '00000000-0000-4000-8000-000000000002';
const ACCT = '00000000-0000-4000-8000-000000000010';

describe('Phase 22: SQLite WAL topology layout persistence', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('persists versioned layouts across WAL reopen and blocks cross-tenant writes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'synclab-top22-'));
    dirs.push(dir);
    const scope = {
      accountId: ACCT,
      workspaceId: WS,
      projectId: PROJ,
      deviceId: 'ui',
      isGuest: false,
    };

    const a1 = new NodeSqliteAdapter({ mode: 'node-file', rootDir: dir, scope });
    a1.open();
    try {
      const store = new NodeSqliteTopologyStore(a1, () => a1.createMutationStore());
      store.saveLayout({
        layoutId: 'lay-1',
        workspaceId: WS,
        projectId: PROJ,
        name: 'Default View',
        formatVersion: 1,
        revision: 2,
        layoutMode: 'manual',
        nodes: [
          { nodeId: 'virtual-device:a', position: { x: 120, y: 240 }, pinned: true, hidden: false },
        ],
        updatedAt: '2026-12-28T12:00:00Z',
      });

      expect(() =>
        store.saveLayout({
          layoutId: 'lay-bad',
          workspaceId: '00000000-0000-4000-8000-000000000099',
          projectId: PROJ,
          name: 'Cross Tenant',
          formatVersion: 1,
          revision: 1,
          layoutMode: 'manual',
          nodes: [],
          updatedAt: '2026-12-28T12:00:00Z',
        }),
      ).toThrow(/Cross-tenant/);
    } finally {
      a1.close();
    }

    const a2 = new NodeSqliteAdapter({ mode: 'node-file', rootDir: dir, scope });
    a2.open();
    try {
      const loaded = new NodeSqliteTopologyStore(a2, () =>
        a2.createMutationStore(),
      ).loadLatestLayout();
      expect(loaded?.revision).toBe(2);
      expect(loaded?.nodes[0]?.position).toEqual({ x: 120, y: 240 });
    } finally {
      a2.close();
    }
  });
});
