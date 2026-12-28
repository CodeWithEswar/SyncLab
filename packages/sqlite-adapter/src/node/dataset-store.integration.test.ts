import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FinancialLedgerEngine,
  InventoryTransactionEngine,
  createDatasetSnapshot,
  type CollectionSchemaV1,
} from '@synclab/core';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteDatasetStore } from './node-dataset-store.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    rmSync(d, { recursive: true, force: true });
  }
});

describe('NodeSqliteDatasetStore (SQLite v19 WAL integration)', () => {
  it('persists immutable schemas, paired inventory transfers, balanced journals, and snapshots across restarts', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'synclab-ds-'));
    tempDirs.push(rootDir);
    const scope = {
      accountId: 'acc-1',
      workspaceId: '11111111-1111-4111-8111-111111111111',
      projectId: '22222222-2222-4222-8222-222222222222',
      deviceId: 'dev_alpha',
      isGuest: false,
    };

    const snap = await createDatasetSnapshot({
      snapshotId: 'snap-v19',
      datasetId: 'ds-1',
      workspaceId: scope.workspaceId,
      projectId: scope.projectId,
      collectionId: 'col-inv',
      schemaVersion: 1,
      consistencyBoundary: 'device_local',
      checkpointCursor: null,
      generatorSeed: 'seed-1',
      records: [],
      createdAt: '2026-12-28T10:03:00.000Z',
    });

    const adapter = new NodeSqliteAdapter({ mode: 'node-file', rootDir, scope });
    adapter.open();
    try {
      const store = new NodeSqliteDatasetStore(adapter, () => adapter.createMutationStore());

      const schema: CollectionSchemaV1 = {
        collectionId: 'col-inv',
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        schemaVersion: 1,
        formatVersion: 1,
        lifecycle: 'published',
        domainType: 'inventory',
        conflictPolicyId: 'operation_merge',
        fields: [{ name: 'sku', label: 'SKU', type: 'string', required: true }],
        constraints: [],
        indexes: [],
        createdAt: '2026-12-28T00:00:00.000Z',
        publishedAt: '2026-12-28T00:01:00.000Z',
      };
      store.saveSchemaVersion(schema);
      expect(() => store.saveSchemaVersion(schema)).toThrow(/immutable/i);

      const inv = new InventoryTransactionEngine(false);
      const recv = inv.execute({
        commandId: 'c1',
        operationId: 'op1',
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        deviceId: scope.deviceId,
        collectionId: 'col-inv',
        domainType: 'inventory',
        commandType: 'inventory.receive',
        schemaVersion: 1,
        createdAt: '2026-12-28T10:00:00.000Z',
        payload: { productId: 'p1', warehouseId: 'wA', quantity: 50 },
      });
      const trf = inv.execute({
        commandId: 'c2',
        operationId: 'op2',
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        deviceId: scope.deviceId,
        collectionId: 'col-inv',
        domainType: 'inventory',
        commandType: 'inventory.transfer',
        schemaVersion: 1,
        createdAt: '2026-12-28T10:01:00.000Z',
        payload: {
          productId: 'p1',
          warehouseId: 'wA',
          destinationWarehouseId: 'wB',
          quantity: 20,
        },
      });
      store.persistInventoryMovements([...recv.movements, ...trf.movements]);
      expect(
        store.listInventoryMovements('p1', 'wA').reduce((s, m) => s + m.quantityDelta, 0),
      ).toBe(30);
      expect(
        store.listInventoryMovements('p1', 'wB').reduce((s, m) => s + m.quantityDelta, 0),
      ).toBe(20);

      const ledger = new FinancialLedgerEngine();
      ledger.registerAccount({
        accountId: 'cash',
        name: 'Cash',
        currency: 'INR',
        kind: 'asset',
        allowNegativeBalance: true,
      });
      ledger.registerAccount({
        accountId: 'equity',
        name: 'Equity',
        currency: 'INR',
        kind: 'equity',
        allowNegativeBalance: true,
      });
      const posted = ledger.post({
        commandId: 'cj1',
        operationId: 'opj1',
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        deviceId: scope.deviceId,
        collectionId: 'col-ledger',
        domainType: 'financial-ledger',
        commandType: 'ledger.opening-balance',
        schemaVersion: 1,
        createdAt: '2026-12-28T10:02:00.000Z',
        payload: {
          currency: 'INR',
          description: 'Opening ₹500',
          entries: [
            { accountId: 'cash', direction: 'debit', amountMinor: '50000' },
            { accountId: 'equity', direction: 'credit', amountMinor: '50000' },
          ],
        },
      });
      if (!posted.transaction) throw new Error('Expected posted transaction');
      store.persistJournalTransaction(posted.transaction);
      store.saveSnapshot(snap);
    } finally {
      adapter.close();
    }

    const reopened = new NodeSqliteAdapter({ mode: 'node-file', rootDir, scope });
    reopened.open();
    try {
      const store2 = new NodeSqliteDatasetStore(reopened, () => reopened.createMutationStore());
      expect(store2.getSchemaVersion('col-inv', 1)?.lifecycle).toBe('published');
      expect(store2.listJournalTransactions()).toHaveLength(1);
      expect(store2.listSnapshots('ds-1')[0]?.checksumSha256).toBe(snap.checksumSha256);
    } finally {
      reopened.close();
    }
  });
});
