import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  InventoryTransactionEngine,
  LocalMutationEngine,
  evaluateInventoryInvariants,
} from '@synclab/core';
import { NodeSqliteMutationStore } from './node-mutation-store.js';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';

const EDITOR = { role: 'editor' as const, authState: 'cached' as const };
const WS = '00000000-0000-4000-8000-000000000100';
const PROJ = '00000000-0000-4000-8000-000000000200';
const ACCT = '00000000-0000-4000-8000-000000000001';
const COL_ID = '00000000-0000-4000-8000-0000000000d1';
const OP_A = '00000000-0000-4000-8000-00000000a001';
const OP_B = '00000000-0000-4000-8000-00000000b001';

describe('Phase 38 — Three-Device File-Backed WAL Reliability Scenario', () => {
  it('survives Device A restart, deduplicates 3x delivery + lost ack, and settles at stock = 70', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'synclab-p38-3dev-'));
    const opened: NodeSqliteAdapter[] = [];
    try {
      const scopeA = {
        accountId: ACCT,
        workspaceId: WS,
        projectId: PROJ,
        deviceId: '00000000-0000-4000-8000-0000000000a1',
        isGuest: false,
      };
      const scopeB = {
        accountId: ACCT,
        workspaceId: WS,
        projectId: PROJ,
        deviceId: '00000000-0000-4000-8000-0000000000b1',
        isGuest: false,
      };
      const scopeC = {
        accountId: ACCT,
        workspaceId: WS,
        projectId: PROJ,
        deviceId: '00000000-0000-4000-8000-0000000000c1',
        isGuest: false,
      };

      // Device A uses real file-backed WAL SQLite to verify close + reopen durability.
      let adapterA = new NodeSqliteAdapter({ scope: scopeA, mode: 'node-file', rootDir: tempRoot });
      adapterA.open();
      opened.push(adapterA);
      adapterA.createCollection({ id: COL_ID, name: 'Inventory', slug: 'inventory' });
      let storeA = new NodeSqliteMutationStore(adapterA, () => adapterA.createMutationStore());
      let engineA = new LocalMutationEngine(storeA);

      const saleARes = await engineA.execute(
        scopeA,
        {
          type: 'create',
          operationId: OP_A,
          collectionId: COL_ID,
          recordId: '00000000-0000-4000-8000-00000000e001',
          payload: { productId: 'SKU-01', warehouseId: 'wh-main', quantity: 10 },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      expect(saleARes.status).toBe('committed');
      expect(storeA.listOutbox()).toHaveLength(1);

      // Restart Device A: close handle cleanly (statement cache cleared) and reopen same WAL file.
      adapterA.close();
      expect(adapterA.getStatementCacheMetrics().entries).toBe(0);

      adapterA = new NodeSqliteAdapter({ scope: scopeA, mode: 'node-file', rootDir: tempRoot });
      adapterA.open();
      opened.push(adapterA);
      storeA = new NodeSqliteMutationStore(adapterA, () => adapterA.createMutationStore());
      engineA = new LocalMutationEngine(storeA);

      const persistedOutboxA = storeA.listOutbox();
      expect(persistedOutboxA).toHaveLength(1);
      expect(persistedOutboxA[0]?.operationId).toBe(OP_A);

      // Device B offline mutation (sale of 20).
      const adapterB = new NodeSqliteAdapter({
        scope: scopeB,
        mode: 'node-file',
        rootDir: tempRoot,
      });
      adapterB.open();
      opened.push(adapterB);
      adapterB.createCollection({ id: COL_ID, name: 'Inventory', slug: 'inventory' });
      const storeB = new NodeSqliteMutationStore(adapterB, () => adapterB.createMutationStore());
      const engineB = new LocalMutationEngine(storeB);

      const saleBRes = await engineB.execute(
        scopeB,
        {
          type: 'create',
          operationId: OP_B,
          collectionId: COL_ID,
          recordId: '00000000-0000-4000-8000-00000000e002',
          payload: { productId: 'SKU-01', warehouseId: 'wh-main', quantity: 20 },
          schemaVersion: 1,
        },
        { policy: EDITOR },
      );
      expect(saleBRes.status).toBe('committed');

      // Device C remains independent with its own derived database ID.
      const adapterC = new NodeSqliteAdapter({
        scope: scopeC,
        mode: 'node-file',
        rootDir: tempRoot,
      });
      adapterC.open();
      opened.push(adapterC);
      expect(adapterC.databaseId).not.toBe(adapterA.databaseId);
      expect(adapterC.databaseId).not.toBe(adapterB.databaseId);

      // Authoritative inventory engine seeded with 100 units.
      const authority = new InventoryTransactionEngine();
      authority.execute({
        commandId: 'cmd-seed',
        operationId: '00000000-0000-4000-8000-00000000f001',
        workspaceId: WS,
        projectId: PROJ,
        deviceId: scopeC.deviceId,
        domainType: 'inventory',
        collectionId: COL_ID,
        schemaVersion: 1,
        commandType: 'inventory.receive',
        payload: { productId: 'SKU-01', warehouseId: 'wh-main', quantity: 100 },
        createdAt: '2026-12-28T00:00:00.000Z',
      });

      // Deliver Device A's sale 3 times (simulating duplicate delivery + lost-ack retry).
      const opIdA = persistedOutboxA[0]?.operationId;
      expect(opIdA).toBe(OP_A);
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = authority.execute({
          commandId: `cmd-a-${attempt}`,
          operationId: opIdA ?? OP_A,
          workspaceId: WS,
          projectId: PROJ,
          deviceId: scopeA.deviceId,
          domainType: 'inventory',
          collectionId: COL_ID,
          schemaVersion: 1,
          commandType: 'inventory.sell',
          payload: { productId: 'SKU-01', warehouseId: 'wh-main', quantity: 10 },
          createdAt: `2026-12-28T00:01:0${attempt}.000Z`,
        });
        expect(res.receipt.status).toBe(attempt === 0 ? 'accepted' : 'duplicate');
      }

      // Deliver Device B's sale.
      const opIdB = storeB.listOutbox()[0]?.operationId;
      expect(opIdB).toBe(OP_B);
      const resB = authority.execute({
        commandId: 'cmd-b-0',
        operationId: opIdB ?? OP_B,
        workspaceId: WS,
        projectId: PROJ,
        deviceId: scopeB.deviceId,
        domainType: 'inventory',
        collectionId: COL_ID,
        schemaVersion: 1,
        commandType: 'inventory.sell',
        payload: { productId: 'SKU-01', warehouseId: 'wh-main', quantity: 20 },
        createdAt: '2026-12-28T00:02:00.000Z',
      });
      expect(resB.receipt.status).toBe('accepted');

      // Authoritative stock MUST equal 70 (100 - 10 - 20) with reconciled projections & passing invariants.
      expect(authority.getPosition('SKU-01', 'wh-main').onHand).toBe(70);
      expect(authority.reconcileProjections().matched).toBe(true);
      expect(evaluateInventoryInvariants(authority).every((r) => r.status === 'PASS')).toBe(true);
    } finally {
      for (const adapter of opened) {
        try {
          adapter.close();
        } catch {
          // Ignore already-closed handles during cleanup.
        }
      }
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
