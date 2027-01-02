import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CollectionSchemaV1, DatasetRecord } from './contracts.js';
import {
  CollectionSchemaRegistry,
  validateCollectionSchema,
  validateRecordAgainstSchema,
} from './schema-registry.js';
import { analyzeSchemaCompatibility, planSchemaMigration } from './schema-compatibility.js';
import { generateSyntheticDataset } from './synthetic-generator.js';
import { BulkOperationManager } from './bulk-engine.js';
import {
  exportRecordsToCsv,
  neutralizeCsvCell,
  parseCsvSafe,
  validateJsonImport,
} from './import-export.js';
import {
  cloneDatasetWithRemappedIds,
  createDatasetSnapshot,
  inspectDatasetResetSafety,
} from './snapshots.js';
import { computeDatasetStatistics, queryDatasetRecords } from './query-engine.js';
import { InventoryTransactionEngine } from '../domains/inventory.js';
import { FinancialLedgerEngine, formatMinorUnits } from '../domains/financial-ledger.js';
import {
  detectContactDuplicateCandidates,
  detectNoteBodyConflict,
  mergeConcurrentTaskEdits,
} from '../domains/collaboration.js';
import { evaluateInventoryInvariants, evaluateLedgerInvariants } from '../domains/invariants.js';

const BASE_PRODUCT_SCHEMA: CollectionSchemaV1 = {
  collectionId: 'col-products',
  workspaceId: '11111111-1111-4111-8111-111111111111',
  projectId: '22222222-2222-4222-8222-222222222222',
  schemaVersion: 1,
  formatVersion: 1,
  lifecycle: 'draft',
  domainType: 'inventory',
  conflictPolicyId: 'operation_merge',
  fields: [
    { name: 'sku', label: 'SKU', type: 'string', required: true, immutable: true, format: 'sku' },
    { name: 'name', label: 'Name', type: 'string', required: true, minLength: 1, maxLength: 80 },
    { name: 'price', label: 'Price', type: 'monetary', required: true, currencyCode: 'INR' },
    { name: 'qty', label: 'Qty', type: 'integer', required: true, minValue: 0 },
    { name: 'note', label: 'Note', type: 'string', required: false, nullable: true },
  ],
  constraints: [],
  indexes: [],
  createdAt: '2026-12-28T00:00:00.000Z',
  publishedAt: null,
};

function makeCmd<T>(opId: string, commandType: string, payload: T) {
  return {
    commandId: `cmd_${opId}`,
    operationId: opId,
    workspaceId: '11111111-1111-4111-8111-111111111111',
    projectId: '22222222-2222-4222-8222-222222222222',
    deviceId: 'dev_alpha',
    collectionId: 'col-domain',
    domainType: 'inventory' as const,
    commandType,
    schemaVersion: 1,
    payload,
    createdAt: '2026-12-28T10:00:00.000Z',
  };
}

describe('Phase 25 — Dynamic Schemas, Compatibility & Migration Safety', () => {
  it('enforces immutable published schemas and strict null vs missing validation', () => {
    expect(validateCollectionSchema(BASE_PRODUCT_SCHEMA).valid).toBe(true);
    const registry = new CollectionSchemaRegistry();
    registry.register(BASE_PRODUCT_SCHEMA);
    registry.publish('col-products', 1, '2026-12-28T01:00:00.000Z');
    expect(() => registry.register(BASE_PRODUCT_SCHEMA)).toThrow(/immutable/i);
    expect(() => registry.get('col-products', 99)).toThrow(/Unknown schema version/i);

    const valid = validateRecordAgainstSchema(BASE_PRODUCT_SCHEMA, {
      sku: 'SKU-001',
      name: 'Router',
      price: { amountMinor: '250000', currency: 'INR' },
      qty: 10,
      note: null,
    });
    expect(valid.valid).toBe(true);

    const bad = validateRecordAgainstSchema(BASE_PRODUCT_SCHEMA, {
      sku: 'SKU-001',
      name: 'Router',
      price: { amountMinor: '250.5', currency: 'INR' }, // float rejected!
      qty: 10,
      note: undefined,
    });
    expect(bad.valid).toBe(false);
    expect(bad.issues.some((i) => i.code === 'INVALID_MONETARY')).toBe(true);

    // Immutable field protection
    const immut = validateRecordAgainstSchema(
      BASE_PRODUCT_SCHEMA,
      {
        sku: 'SKU-002',
        name: 'Router',
        price: { amountMinor: '250000', currency: 'INR' },
        qty: 10,
      },
      { existingRecord: { sku: 'SKU-001' } },
    );
    expect(immut.issues.some((i) => i.code === 'IMMUTABLE_FIELD_CHANGED')).toBe(true);
  });

  it('detects breaking changes, blocks CRDT reinterpretation, and plans offline-safe migrations (Scenario I)', () => {
    const v2Breaking: CollectionSchemaV1 = {
      ...BASE_PRODUCT_SCHEMA,
      schemaVersion: 2,
      fields: [
        ...BASE_PRODUCT_SCHEMA.fields,
        { name: 'requiredCode', label: 'Code', type: 'string', required: true },
      ],
    };
    const report = analyzeSchemaCompatibility(BASE_PRODUCT_SCHEMA, v2Breaking);
    expect(report.overall).toBe('breaking');

    const crdtFrom: CollectionSchemaV1 = {
      ...BASE_PRODUCT_SCHEMA,
      fields: [{ name: 'hits', label: 'Hits', type: 'crdt_g_counter', required: true }],
    };
    const crdtTo: CollectionSchemaV1 = {
      ...crdtFrom,
      schemaVersion: 2,
      fields: [{ name: 'hits', label: 'Hits', type: 'crdt_pn_counter', required: true }],
    };
    expect(analyzeSchemaCompatibility(crdtFrom, crdtTo).overall).toBe('unsupported');

    const rec: DatasetRecord = {
      recordId: 'r1',
      collectionId: 'col-products',
      schemaVersion: 1,
      origin: 'user',
      payload: {
        sku: 'SKU-001',
        name: 'Switch',
        price: { amountMinor: '100', currency: 'INR' },
        qty: 5,
      },
      localRevision: 1,
      serverRevision: 1,
      deletedAt: null,
      updatedAt: '2026-12-28T00:00:00.000Z',
      deviceId: 'dev_a',
      syncState: 'synced',
    };
    const plan = planSchemaMigration({
      planId: 'mig-1',
      fromSchema: BASE_PRODUCT_SCHEMA,
      toSchema: v2Breaking,
      transforms: [],
      existingRecords: [rec],
      pendingOperationCount: 3,
    });
    expect(plan.invalidRecordCount).toBe(1);
    expect(plan.preservesPendingOperations).toBe(true);
    expect(plan.preservesOperationFingerprints).toBe(true);
  });
});

describe('Phase 25 — Inventory Engine (Scenarios A, B, D) & PBT', () => {
  it('merges concurrent valid sales (100 - 10 - 20 = 70), rejects overselling (70 vs 50), and conserves transfers', () => {
    const inv = new InventoryTransactionEngine(false);
    inv.execute(
      makeCmd('op_init', 'inventory.receive', {
        productId: 'p1',
        warehouseId: 'wA',
        quantity: 100,
      }),
    );
    inv.execute(
      makeCmd('op_alpha', 'inventory.sell', { productId: 'p1', warehouseId: 'wA', quantity: 10 }),
    );
    inv.execute(
      makeCmd('op_beta', 'inventory.sell', { productId: 'p1', warehouseId: 'wA', quantity: 20 }),
    );
    // Duplicate delivery of op_alpha must not subtract twice
    const dup = inv.execute(
      makeCmd('op_alpha', 'inventory.sell', { productId: 'p1', warehouseId: 'wA', quantity: 10 }),
    );
    expect(dup.receipt.status).toBe('duplicate');
    expect(inv.getPosition('p1', 'wA').onHand).toBe(70);

    // Transfer 25 from wA -> wB atomically
    inv.execute(
      makeCmd('op_trf', 'inventory.transfer', {
        productId: 'p1',
        warehouseId: 'wA',
        destinationWarehouseId: 'wB',
        quantity: 25,
      }),
    );
    expect(inv.getPosition('p1', 'wA').onHand + inv.getPosition('p1', 'wB').onHand).toBe(70);

    // Scenario B: Overselling rejected without clamping to zero
    const over = new InventoryTransactionEngine(false);
    over.execute(
      makeCmd('o0', 'inventory.receive', { productId: 'p1', warehouseId: 'wA', quantity: 100 }),
    );
    const s1 = over.execute(
      makeCmd('o1', 'inventory.sell', { productId: 'p1', warehouseId: 'wA', quantity: 70 }),
    );
    const s2 = over.execute(
      makeCmd('o2', 'inventory.sell', { productId: 'p1', warehouseId: 'wA', quantity: 50 }),
    );
    expect(s1.receipt.status).toBe('accepted');
    expect(s2.receipt.status).toBe('rejected');
    expect(over.getPosition('p1', 'wA').onHand).toBe(30);
    expect(evaluateInventoryInvariants(over).every((i) => i.status === 'PASS')).toBe(true);
  });

  it('property-based: inventory movement sequence always reconciles and conserves transfers', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            kind: fc.constantFrom('receive', 'sell', 'transfer'),
            qty: fc.integer({ min: 1, max: 30 }),
          }),
          { minLength: 1, maxLength: 30 },
        ),
        (ops) => {
          const eng = new InventoryTransactionEngine(false);
          let expectedTotal = 0;
          ops.forEach((op, i) => {
            const res = eng.execute(
              makeCmd(`pbt_${i}`, `inventory.${op.kind}`, {
                productId: 'p1',
                warehouseId: 'wA',
                destinationWarehouseId: 'wB',
                quantity: op.qty,
              }),
            );
            if (res.receipt.status === 'accepted') {
              if (op.kind === 'receive') expectedTotal += op.qty;
              if (op.kind === 'sell') expectedTotal -= op.qty;
            }
          });
          const actualTotal =
            eng.getPosition('p1', 'wA').onHand + eng.getPosition('p1', 'wB').onHand;
          expect(actualTotal).toBe(expectedTotal);
          expect(eng.getPosition('p1', 'wA').onHand).toBeGreaterThanOrEqual(0);
          expect(eng.reconcileProjections().matched).toBe(true);
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('Phase 25 — Financial Ledger (Scenarios C, E) & Exact Precision', () => {
  it('enforces exact BigInt scales, lost-ack idempotency, balanced debits=credits, and immutable reversals', () => {
    expect(formatMinorUnits('100050', 'INR')).toBe('INR 1000.50');
    expect(formatMinorUnits('1500', 'JPY')).toBe('JPY 1500');
    expect(formatMinorUnits('12345', 'KWD')).toBe('KWD 12.345');

    const ledger = new FinancialLedgerEngine();
    ledger.registerAccount({
      accountId: 'cash',
      name: 'Cash',
      currency: 'INR',
      kind: 'asset',
      allowNegativeBalance: false,
    });
    ledger.registerAccount({
      accountId: 'equity',
      name: 'Equity',
      currency: 'INR',
      kind: 'equity',
      allowNegativeBalance: true,
    });
    ledger.registerAccount({
      accountId: 'escrow',
      name: 'Escrow',
      currency: 'INR',
      kind: 'asset',
      allowNegativeBalance: false,
    });

    // Opening balance: ₹10,000.00
    ledger.post({
      ...makeCmd('op_open', 'ledger.opening-balance', {
        currency: 'INR',
        description: 'Opening balance',
        entries: [
          { accountId: 'cash', direction: 'debit', amountMinor: '1000000' },
          { accountId: 'equity', direction: 'credit', amountMinor: '1000000' },
        ],
      }),
      domainType: 'financial-ledger',
    });

    // Reject unbalanced journal
    const bad = ledger.post({
      ...makeCmd('op_bad', 'ledger.transfer', {
        currency: 'INR',
        description: 'Bad',
        entries: [
          { accountId: 'escrow', direction: 'debit', amountMinor: '500' },
          { accountId: 'cash', direction: 'credit', amountMinor: '499' },
        ],
      }),
      domainType: 'financial-ledger',
    });
    expect(bad.receipt.status).toBe('rejected');

    // Scenario C: Lost ack on ₹1,000.00 transfer -> retry same operationId
    const txCmd = {
      ...makeCmd('op_trf_1000', 'ledger.transfer', {
        currency: 'INR',
        description: 'Transfer ₹1,000',
        entries: [
          { accountId: 'escrow', direction: 'debit' as const, amountMinor: '100000' },
          { accountId: 'cash', direction: 'credit' as const, amountMinor: '100000' },
        ],
      }),
      domainType: 'financial-ledger' as const,
    };
    const first = ledger.post(txCmd);
    const retry = ledger.post(txCmd);
    expect(first.receipt.status).toBe('accepted');
    expect(retry.receipt.status).toBe('duplicate');
    expect(ledger.getAccount('escrow')?.balanceMinor).toBe('100000');
    expect(ledger.getAccount('cash')?.balanceMinor).toBe('900000');

    // Scenario E: Reversal restores balances immutably
    const rev = ledger.reverse({
      commandId: 'cmd_rev_1',
      operationId: 'op_rev_1',
      workspaceId: 'w',
      projectId: 'p',
      deviceId: 'd',
      collectionId: 'c',
      originalTransactionId: first.transaction?.transactionId ?? '',
      reason: 'Customer cancellation',
      reversedAt: '2026-12-28T11:00:00.000Z',
    });
    expect(rev.receipt.status).toBe('accepted');
    expect(ledger.getAccount('cash')?.balanceMinor).toBe('1000000');
    expect(ledger.getAccount('escrow')?.balanceMinor).toBe('0');
    expect(ledger.listTransactions()).toHaveLength(3);
    expect(evaluateLedgerInvariants(ledger, 'INR').every((i) => i.status === 'PASS')).toBe(true);
  });

  it('property-based: balanced BigInt transfers always keep trial balance exact', () => {
    fc.assert(
      fc.property(
        fc.array(fc.bigInt({ min: 1n, max: 1_000_000_000_000n }), { minLength: 1, maxLength: 20 }),
        (amounts) => {
          const ledger = new FinancialLedgerEngine();
          ledger.registerAccount({
            accountId: 'a',
            name: 'A',
            currency: 'INR',
            kind: 'asset',
            allowNegativeBalance: true,
          });
          ledger.registerAccount({
            accountId: 'b',
            name: 'B',
            currency: 'INR',
            kind: 'asset',
            allowNegativeBalance: true,
          });
          amounts.forEach((amt, i) => {
            const res = ledger.post({
              ...makeCmd(`l_${i}`, 'ledger.transfer', {
                currency: 'INR',
                description: 'pbt',
                entries: [
                  { accountId: 'a', direction: 'debit', amountMinor: amt.toString() },
                  { accountId: 'b', direction: 'credit', amountMinor: amt.toString() },
                ],
              }),
              domainType: 'financial-ledger',
            });
            expect(res.receipt.status).toBe('accepted');
          });
          expect(ledger.computeTrialBalance('INR').balanced).toBe(true);
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe('Phase 25 — Collaboration, Generators, Bulk, Import/Export, Snapshots & Queries', () => {
  it('merges disjoint task edits (Scenario F), flags overlapping note edits (Scenario G), and detects contact duplicates', async () => {
    const taskMerge = mergeConcurrentTaskEdits(
      {
        id: 't1',
        title: 'Old',
        description: null,
        status: 'todo',
        priority: 'low',
        assignee: null,
        completed: false,
      },
      {
        id: 't1',
        title: 'New Title',
        description: null,
        status: 'todo',
        priority: 'low',
        assignee: null,
        completed: false,
      },
      {
        id: 't1',
        title: 'Old',
        description: null,
        status: 'in_progress',
        priority: 'low',
        assignee: null,
        completed: false,
      },
    );
    expect(taskMerge.proposedPayload).toMatchObject({
      title: 'New Title',
      status: 'in_progress',
    });

    const noteConflict = detectNoteBodyConflict(
      { id: 'n1', title: 'Note', body: 'v0', tags: [] },
      { id: 'n1', title: 'Note', body: 'alpha', tags: [] },
      { id: 'n1', title: 'Note', body: 'beta', tags: [] },
    );
    expect(noteConflict.hasBodyConflict).toBe(true);

    const dups = await detectContactDuplicateCandidates([
      {
        id: 'c1',
        displayName: 'Maya Chen',
        email: 'maya@example.invalid',
        phone: '1',
        organization: 'Org',
      },
      {
        id: 'c2',
        displayName: 'Maya Chen',
        email: 'maya@example.invalid',
        phone: '2',
        organization: 'Org',
      },
    ]);
    expect(dups.length).toBeGreaterThanOrEqual(1);
    expect(dups[0]?.autoMerged).toBe(false);
  });

  it('produces reproducible synthetic datasets with @example.invalid domains and supports bulk interrupt/resume (Scenario J)', async () => {
    const a = await generateSyntheticDataset({
      domainType: 'contacts',
      seed: 'seed-42',
      count: 5,
      schemaVersion: 1,
      includeEdgeCases: true,
    });
    const b = await generateSyntheticDataset({
      domainType: 'contacts',
      seed: 'seed-42',
      count: 5,
      schemaVersion: 1,
      includeEdgeCases: true,
    });
    expect(a.configFingerprint).toBe(b.configFingerprint);
    expect(a.records).toEqual(b.records);
    expect(String(a.records[0]?.['email'])).toMatch(/@example\.invalid$/);

    const bulk = new BulkOperationManager();
    const seen = new Set<string>();
    let execCalls = 0;
    const items = [1, 2, 3, 4].map((n) => ({ itemId: `item_${n}`, payload: n }));
    const first = await bulk.runJob({
      jobId: 'job-1',
      atomicityMode: 'per_record',
      items,
      interruptAfterCount: 2,
      executeItem: async (it) => {
        execCalls += 1;
        seen.add(it.itemId);
        return Promise.resolve({ ok: true as const });
      },
    });
    expect(first.lifecycle).toBe('interrupted');
    expect(first.committedCount).toBe(2);

    const resumed = await bulk.runJob({
      jobId: 'job-1',
      atomicityMode: 'per_record',
      items,
      executeItem: async (it) => {
        execCalls += 1;
        seen.add(it.itemId);
        return Promise.resolve({ ok: true as const });
      },
    });
    expect(resumed.lifecycle).toBe('completed');
    expect(execCalls).toBe(4); // zero duplicate executions!
  });

  it('blocks CSV/JSON malicious payloads (Scenario K), neutralizes formula injection, clones safely & protects reset (Scenario N)', async () => {
    const csv = parseCsvSafe('name,note\n"Alice, A.","line1\nline2 ""quoted"""');
    expect(csv.ok).toBe(true);
    expect(csv.rows[0]?.['note']).toBe('line1\nline2 "quoted"');
    expect(neutralizeCsvCell('=CMD|"/c calc"!A0')).toBe('"\'=CMD|""/c calc""!A0"');
    expect(exportRecordsToCsv([{ title: '=SUM(A1)' }], ['title'])).toContain("'=SUM(A1)");

    const protoJson = validateJsonImport({
      rawJson: '{"formatVersion":1,"records":[{"__proto__":{"polluted":true}}]}',
      schema: BASE_PRODUCT_SCHEMA,
      duplicatePolicy: 'reject',
    });
    expect(protoJson.ok).toBe(false);

    const stripped = validateJsonImport({
      rawJson: JSON.stringify({
        formatVersion: 1,
        records: [
          {
            sku: 'SKU-100',
            name: 'Valid',
            price: { amountMinor: '100', currency: 'INR' },
            qty: 1,
            serverRevision: 999,
          },
        ],
      }),
      schema: BASE_PRODUCT_SCHEMA,
      duplicatePolicy: 'reject',
    });
    expect(stripped.ok).toBe(true);
    expect(stripped.strippedServerFields).toBe(1);

    const recs: DatasetRecord[] = [
      {
        recordId: 'r1',
        collectionId: 'col-products',
        schemaVersion: 1,
        origin: 'synthetic',
        payload: { sku: 'SKU-001', name: 'Alpha' },
        localRevision: 2,
        serverRevision: 2,
        deletedAt: null,
        updatedAt: '2026-12-28T00:00:00.000Z',
        deviceId: 'dev_a',
        syncState: 'synced',
      },
      {
        recordId: 'r2',
        collectionId: 'col-products',
        schemaVersion: 1,
        origin: 'synthetic',
        payload: { sku: 'SKU-002', name: 'Beta' },
        localRevision: 1,
        serverRevision: 0,
        deletedAt: null,
        updatedAt: '2026-12-28T00:00:00.000Z',
        deviceId: 'dev_a',
        syncState: 'pending',
      },
    ];
    const snap = await createDatasetSnapshot({
      snapshotId: 'snap-1',
      datasetId: 'ds-1',
      workspaceId: '11111111-1111-4111-8111-111111111111',
      projectId: '22222222-2222-4222-8222-222222222222',
      collectionId: 'col-products',
      schemaVersion: 1,
      consistencyBoundary: 'device_local',
      checkpointCursor: null,
      generatorSeed: 'seed-1',
      records: recs,
      createdAt: '2026-12-28T00:00:00.000Z',
    });
    const cloned = cloneDatasetWithRemappedIds({
      source: snap,
      targetDatasetId: 'ds-2',
      targetCollectionId: 'col-products-2',
      allocateId: (id) => `clone_${id}`,
      targetDeviceId: 'dev_b',
      clonedAt: '2026-12-28T01:00:00.000Z',
    });
    expect(cloned.records[0]?.serverRevision).toBe(0);
    expect(cloned.records[0]?.recordId).toBe('clone_r1');

    const reset = inspectDatasetResetSafety({
      pendingOperationCount: 2,
      unresolvedConflictCount: 1,
      activeExperimentCount: 0,
      affectedRecordCount: 2,
    });
    expect(reset.requiresExplicitConfirmation).toBe(true);
    expect(reset.warnings.length).toBe(2);

    const queried = queryDatasetRecords(recs, { search: 'beta', allowedFields: ['sku', 'name'] });
    expect(queried.items.map((i) => i.recordId)).toEqual(['r2']);
    const stats = computeDatasetStatistics({
      scope: 'local',
      records: recs,
      pendingOperations: 1,
      rejectedOperations: 0,
      unresolvedConflicts: 0,
      schemaVersion: 1,
      lastSyncObservedAt: null,
    });
    expect(stats.activeRecords).toBe(2);
    expect(stats.pendingOperations).toBe(1);
  });
});

it('validates opt-in distributed counters against their configured field type and format', async () => {
  for (const counterType of ['g-counter', 'pn-counter'] as const) {
    const schema: CollectionSchemaV1 = {
      ...BASE_PRODUCT_SCHEMA,
      domainType: 'distributed-counter',
      fields: [
        {
          name: 'counter',
          label: 'Counter',
          type: counterType === 'g-counter' ? 'crdt_g_counter' : 'crdt_pn_counter',
          required: true,
        },
      ],
    };
    const result = await generateSyntheticDataset({
      domainType: 'distributed-counter',
      counterType,
      seed: 'test',
      count: 1,
      schemaVersion: 1,
    });
    const counter = result.records[0]?.['counter'];
    expect(validateRecordAgainstSchema(schema, { counter }).valid).toBe(true);
    for (const bad of [
      42,
      {},
      {
        crdtType: counterType,
        crdtVersion: 1,
        stateFormatVersion: 1,
        state: { counts: { alpha: '-1' } },
      },
    ]) {
      expect(validateRecordAgainstSchema(schema, { counter: bad }).valid).toBe(false);
    }
  }
});
