import type { DatabaseSync } from 'node:sqlite';
import type {
  CollectionSchemaV1,
  DatasetSnapshotV1,
  JournalTransactionRecord,
  StockMovementRecord,
} from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

/**
 * Durable SQLite WAL store for Phase 25 schemas, immutable inventory movements,
 * balanced double-entry journal postings, and checksummed dataset snapshots (`DATA-005`, `DATA-014`, `DATA-025`).
 */
export class NodeSqliteDatasetStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public saveSchemaVersion(schema: CollectionSchemaV1): void {
    if (
      schema.workspaceId !== this.adapter.scope.workspaceId ||
      schema.projectId !== this.adapter.scope.projectId
    ) {
      throw new Error('Cross-tenant schema write prohibited (DATA-001).');
    }
    const existing = this.getDb()
      .prepare(
        'SELECT lifecycle FROM local_collection_schemas WHERE collection_id = ? AND schema_version = ?',
      )
      .get(schema.collectionId, schema.schemaVersion) as { lifecycle: string } | undefined;
    if (existing && (existing.lifecycle === 'published' || existing.lifecycle === 'deprecated')) {
      throw new Error(
        `Published schema ${schema.collectionId}@v${schema.schemaVersion} is immutable (DATA-005).`,
      );
    }
    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_collection_schemas (
             collection_id, schema_version, workspace_id, project_id, domain_type, lifecycle, schema_json, published_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (collection_id, schema_version) DO UPDATE SET
             lifecycle = excluded.lifecycle,
             schema_json = excluded.schema_json,
             published_at = excluded.published_at`,
        )
        .run(
          schema.collectionId,
          schema.schemaVersion,
          schema.workspaceId,
          schema.projectId,
          schema.domainType,
          schema.lifecycle,
          JSON.stringify(schema),
          schema.publishedAt,
        );
    });
  }

  public getSchemaVersion(collectionId: string, schemaVersion: number): CollectionSchemaV1 | null {
    const row = this.getDb()
      .prepare(
        'SELECT schema_json FROM local_collection_schemas WHERE collection_id = ? AND schema_version = ?',
      )
      .get(collectionId, schemaVersion) as { schema_json: string } | undefined;
    return row ? (JSON.parse(row.schema_json) as CollectionSchemaV1) : null;
  }

  /**
   * Persists one or more paired inventory movements atomically (e.g. warehouse transfer).
   */
  public persistInventoryMovements(movements: readonly StockMovementRecord[]): void {
    if (movements.length === 0) return;
    this.adapter.transaction(() => {
      const stmt = this.getDb().prepare(
        `INSERT INTO local_inventory_movements (
           movement_id, operation_id, command_type, product_id, warehouse_id,
           quantity_delta, transfer_group_id, reverses_movement_id, reason, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const m of movements) {
        stmt.run(
          m.movementId,
          m.operationId,
          m.commandType,
          m.productId,
          m.warehouseId,
          m.quantityDelta,
          m.transferGroupId,
          m.reversesMovementId,
          m.reason,
          m.createdAt,
        );
      }
    });
  }

  public listInventoryMovements(
    productId: string,
    warehouseId: string,
  ): readonly StockMovementRecord[] {
    const rows = this.getDb()
      .prepare(
        `SELECT movement_id, operation_id, command_type, product_id, warehouse_id,
                quantity_delta, transfer_group_id, reverses_movement_id, reason, created_at
         FROM local_inventory_movements
         WHERE product_id = ? AND warehouse_id = ?
         ORDER BY created_at ASC, movement_id ASC`,
      )
      .all(productId, warehouseId) as {
      movement_id: string;
      operation_id: string;
      command_type: string;
      product_id: string;
      warehouse_id: string;
      quantity_delta: number;
      transfer_group_id: string | null;
      reverses_movement_id: string | null;
      reason: string | null;
      created_at: string;
    }[];
    return rows.map((r) => ({
      movementId: r.movement_id,
      operationId: r.operation_id,
      commandType: r.command_type as StockMovementRecord['commandType'],
      productId: r.product_id,
      warehouseId: r.warehouse_id,
      quantityDelta: r.quantity_delta,
      transferGroupId: r.transfer_group_id,
      reversesMovementId: r.reverses_movement_id,
      reason: r.reason,
      createdAt: r.created_at,
    }));
  }

  /**
   * Persists a balanced journal transaction and all entries atomically (`DATA-012`–`DATA-014`).
   */
  public persistJournalTransaction(tx: JournalTransactionRecord): void {
    let debits = 0n;
    let credits = 0n;
    for (const e of tx.entries) {
      const amt = BigInt(e.amountMinor);
      if (amt <= 0n) throw new Error('Journal entry amountMinor must be positive.');
      if (e.direction === 'debit') debits += amt;
      else credits += amt;
    }
    if (tx.entries.length < 2 || debits !== credits) {
      throw new Error('Cannot persist unbalanced double-entry journal transaction.');
    }

    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_journal_transactions (
             transaction_id, operation_id, currency, description, status, reverses_transaction_id, posted_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          tx.transactionId,
          tx.operationId,
          tx.currency,
          tx.description,
          tx.status,
          tx.reversesTransactionId,
          tx.postedAt,
        );
      const stmt = this.getDb().prepare(
        `INSERT INTO local_journal_entries (
           entry_id, transaction_id, account_id, direction, amount_minor
         ) VALUES (?, ?, ?, ?, ?)`,
      );
      for (const e of tx.entries) {
        stmt.run(e.entryId, tx.transactionId, e.accountId, e.direction, e.amountMinor);
      }
    });
  }

  public listJournalTransactions(): readonly JournalTransactionRecord[] {
    const db = this.getDb();
    const txRows = db
      .prepare(
        `SELECT transaction_id, operation_id, currency, description, status, reverses_transaction_id, posted_at
         FROM local_journal_transactions
         ORDER BY posted_at ASC, transaction_id ASC`,
      )
      .all() as {
      transaction_id: string;
      operation_id: string;
      currency: string;
      description: string;
      status: 'posted' | 'reversed';
      reverses_transaction_id: string | null;
      posted_at: string;
    }[];
    const entryStmt = db.prepare(
      `SELECT entry_id, transaction_id, account_id, direction, amount_minor
       FROM local_journal_entries WHERE transaction_id = ? ORDER BY entry_id ASC`,
    );
    return txRows.map((t) => {
      const entries = entryStmt.all(t.transaction_id) as {
        entry_id: string;
        transaction_id: string;
        account_id: string;
        direction: 'debit' | 'credit';
        amount_minor: string;
      }[];
      return {
        transactionId: t.transaction_id,
        operationId: t.operation_id,
        currency: t.currency,
        description: t.description,
        status: t.status,
        reversesTransactionId: t.reverses_transaction_id,
        postedAt: t.posted_at,
        entries: entries.map((e) => ({
          entryId: e.entry_id,
          transactionId: e.transaction_id,
          accountId: e.account_id,
          direction: e.direction,
          amountMinor: e.amount_minor,
        })),
      };
    });
  }

  public saveSnapshot(snapshot: DatasetSnapshotV1): void {
    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_dataset_snapshots (
             snapshot_id, dataset_id, collection_id, schema_version, consistency_boundary,
             record_count, checksum_sha256, snapshot_json, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          snapshot.snapshotId,
          snapshot.datasetId,
          snapshot.collectionId,
          snapshot.schemaVersion,
          snapshot.consistencyBoundary,
          snapshot.recordCount,
          snapshot.checksumSha256,
          JSON.stringify(snapshot),
          snapshot.createdAt,
        );
    });
  }

  public listSnapshots(datasetId: string): readonly DatasetSnapshotV1[] {
    const rows = this.getDb()
      .prepare(
        'SELECT snapshot_json FROM local_dataset_snapshots WHERE dataset_id = ? ORDER BY created_at DESC',
      )
      .all(datasetId) as { snapshot_json: string }[];
    return rows.map((r) => JSON.parse(r.snapshot_json) as DatasetSnapshotV1);
  }
}
