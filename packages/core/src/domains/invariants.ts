import type { DomainInvariantResult, DomainTemplateV1 } from './contracts.js';
import type { FinancialLedgerEngine } from './financial-ledger.js';
import type { InventoryTransactionEngine } from './inventory.js';

export const DOMAIN_CHAOS_ACTIONS = [
  'inventory.receive',
  'inventory.sell',
  'inventory.transfer',
  'ledger.post',
  'ledger.transfer',
  'ledger.reverse',
  'task.create',
  'task.update',
  'note.update',
  'counter.increment',
  'dataset.generate',
] as const;

export const DOMAIN_CHAOS_ASSERTIONS = [
  'inventory.non_negative',
  'inventory.transfer_conservation',
  'inventory.projection_reconciled',
  'ledger.balanced_trial_balance',
  'ledger.no_duplicate_transactions',
  'ledger.immutable_entries',
  'dataset.replica_convergence',
] as const;

export const DOMAIN_TEMPLATES_V1: readonly DomainTemplateV1[] = [
  {
    templateId: 'inventory',
    version: 1,
    name: 'Inventory Studio',
    description:
      'Immutable stock movements, reservations, atomic warehouse transfers, and concurrent overselling guards.',
    requiredCollections: ['products', 'warehouses', 'stock_movements', 'reservations'],
    supportedCommands: [
      'inventory.receive',
      'inventory.sell',
      'inventory.adjust',
      'inventory.transfer',
      'inventory.reserve',
      'inventory.release-reservation',
      'inventory.fulfill-reservation',
      'inventory.reverse-movement',
    ],
    conflictStrategy: 'operation_merge_with_authoritative_constraint',
    supportedAssertions: [
      'inventory.non_negative',
      'inventory.transfer_conservation',
      'inventory.projection_reconciled',
    ],
    laboratoryOnlyNotice: 'Laboratory simulation only — not a production ERP guarantee.',
  },
  {
    templateId: 'financial-ledger',
    version: 1,
    name: 'Financial Ledger',
    description:
      'Exact BigInt minor-unit double-entry bookkeeping, immutable journal entries, reversals, and lost-ack idempotency.',
    requiredCollections: ['ledger_accounts', 'journal_transactions', 'journal_entries'],
    supportedCommands: [
      'ledger.opening-balance',
      'ledger.deposit',
      'ledger.withdrawal',
      'ledger.transfer',
      'ledger.reverse',
    ],
    conflictStrategy: 'authoritative_double_entry_immutable',
    supportedAssertions: [
      'ledger.balanced_trial_balance',
      'ledger.no_duplicate_transactions',
      'ledger.immutable_entries',
    ],
    laboratoryOnlyNotice:
      'Educational double-entry simulation only — no real money or banking integration.',
  },
  {
    templateId: 'task-management',
    version: 1,
    name: 'Task Management',
    description:
      'Concurrent task editing with disjoint field-level merge and overlapping conflict detection.',
    requiredCollections: ['tasks'],
    supportedCommands: ['task.create', 'task.update', 'task.complete', 'task.delete'],
    conflictStrategy: 'three_way_field_merge',
    supportedAssertions: ['dataset.replica_convergence'],
    laboratoryOnlyNotice: 'Synthetic laboratory dataset.',
  },
  {
    templateId: 'notes',
    version: 1,
    name: 'Notes Studio',
    description:
      'Offline note editing with conservative conflict handling (no fake sequence CRDT claims).',
    requiredCollections: ['notes'],
    supportedCommands: ['note.create', 'note.update', 'note.delete'],
    conflictStrategy: 'manual_or_conservative_three_way',
    supportedAssertions: ['dataset.replica_convergence'],
    laboratoryOnlyNotice:
      'Conservative field-level conflicts; not collaborative sequence CRDT editing.',
  },
  {
    templateId: 'contacts',
    version: 1,
    name: 'Contact Directory',
    description:
      'Synthetic @example.invalid directory with hash-based duplicate candidate detection.',
    requiredCollections: ['contacts'],
    supportedCommands: ['contact.create', 'contact.update', 'contact.delete'],
    conflictStrategy: 'field_level_merge_manual_dedup',
    supportedAssertions: ['dataset.replica_convergence'],
    laboratoryOnlyNotice: 'Uses strictly reserved synthetic @example.invalid addresses.',
  },
  {
    templateId: 'distributed-counter',
    version: 1,
    name: 'Distributed Counters',
    description:
      'Reuses Phase 19 G-Counter & PN-Counter semilattice CRDTs with replica inspection.',
    requiredCollections: ['counters'],
    supportedCommands: ['counter.increment', 'counter.decrement', 'counter.merge'],
    conflictStrategy: 'crdt_semilattice_merge',
    supportedAssertions: ['dataset.replica_convergence'],
    laboratoryOnlyNotice:
      'CRDT convergence does not imply business invariant enforcement (DATA-017).',
  },
  {
    templateId: 'generic',
    version: 1,
    name: 'Custom Collection',
    description: 'Declarative versioned schemas with typed constraints and zero arbitrary scripts.',
    requiredCollections: ['custom_records'],
    supportedCommands: ['record.create', 'record.update', 'record.delete'],
    conflictStrategy: 'configurable_registered_policy',
    supportedAssertions: ['dataset.replica_convergence'],
    laboratoryOnlyNotice: 'No arbitrary JS/SQL execution permitted.',
  },
];

/**
 * Evaluates live inventory invariants strictly from engine evidence (`DATA-016`, `DATA-034`).
 */
export function evaluateInventoryInvariants(
  engine: InventoryTransactionEngine,
  options: { readonly allowNegativeStock?: boolean; readonly evaluationBoundary?: string } = {},
): readonly DomainInvariantResult[] {
  const positions = engine.listPositions('authoritative');
  const reconciliation = engine.reconcileProjections();
  const boundary = options.evaluationBoundary ?? 'authoritative_engine';
  const negativePositions = positions.filter((p) => p.onHand < 0);

  return [
    {
      invariantId: 'inventory.non_negative',
      domainType: 'inventory',
      severity: 'critical',
      status: options.allowNegativeStock
        ? 'NOT_EVALUATED'
        : negativePositions.length === 0
          ? 'PASS'
          : 'FAIL',
      expected: 'All stock positions >= 0 on hand',
      actual:
        negativePositions.length === 0
          ? `${positions.length} position(s) >= 0`
          : `${negativePositions.length} negative position(s) detected`,
      evaluationBoundary: boundary,
      evidenceRefs: negativePositions.map((p) => `${p.productId}:${p.warehouseId}=${p.onHand}`),
    },
    {
      invariantId: 'inventory.projection_reconciled',
      domainType: 'inventory',
      severity: 'critical',
      status: reconciliation.matched ? 'PASS' : 'FAIL',
      expected: 'Materialized stock equals sum of immutable movements',
      actual: reconciliation.matched
        ? `${reconciliation.checkedPositions} position(s) reconciled`
        : `${reconciliation.mismatches.length} mismatch(es) found`,
      evaluationBoundary: boundary,
      evidenceRefs: reconciliation.mismatches.map((m) => `${m.productId}:${m.warehouseId}`),
    },
  ];
}

/**
 * Evaluates live financial ledger invariants strictly from exact BigInt entries (`DATA-012`–`DATA-015`).
 */
export function evaluateLedgerInvariants(
  engine: FinancialLedgerEngine,
  currency: string,
  options: { readonly evaluationBoundary?: string } = {},
): readonly DomainInvariantResult[] {
  const trial = engine.computeTrialBalance(currency);
  const txs = engine.listTransactions();
  const boundary = options.evaluationBoundary ?? 'authoritative_ledger';
  const uniqueOpIds = new Set(txs.map((t) => t.operationId));

  return [
    {
      invariantId: 'ledger.balanced_trial_balance',
      domainType: 'financial-ledger',
      severity: 'critical',
      status: trial.balanced ? 'PASS' : 'FAIL',
      expected: 'Total debits === Total credits (exact BigInt minor units)',
      actual: `debits=${trial.totalDebitsMinor}, credits=${trial.totalCreditsMinor} (${currency})`,
      evaluationBoundary: boundary,
      evidenceRefs: txs.map((t) => t.transactionId),
    },
    {
      invariantId: 'ledger.no_duplicate_transactions',
      domainType: 'financial-ledger',
      severity: 'critical',
      status: uniqueOpIds.size === txs.length ? 'PASS' : 'FAIL',
      expected: 'Every posted journal transaction has a unique operationId',
      actual: `${uniqueOpIds.size} unique opId(s) across ${txs.length} transaction(s)`,
      evaluationBoundary: boundary,
      evidenceRefs: txs.map((t) => t.operationId),
    },
  ];
}
