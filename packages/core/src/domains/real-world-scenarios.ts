import type { DomainInvariantResult } from './contracts.js';
import {
  detectNoteBodyConflict,
  mergeConcurrentTaskEdits,
  type NoteRecord,
  type TaskRecord,
} from './collaboration.js';
import { FinancialLedgerEngine, type JournalTransactionRecord } from './financial-ledger.js';
import { InventoryTransactionEngine } from './inventory.js';
import { evaluateInventoryInvariants, evaluateLedgerInvariants } from './invariants.js';

export type InventorySyncStrategy = 'naive_overwrite' | 'validated_movements';

export interface InventoryComparisonScenarioResult {
  readonly strategy: InventorySyncStrategy;
  readonly initialStock: number;
  readonly deviceASale: number;
  readonly deviceBSale: number;
  readonly deviceAProvisional: number;
  readonly deviceBProvisional: number;
  readonly deviceAStatus: 'accepted' | 'rejected' | 'overwritten';
  readonly deviceBStatus: 'accepted' | 'rejected';
  readonly finalStock: number;
  readonly lostSaleCount: number;
  readonly oversold: boolean;
  readonly invariants: readonly DomainInvariantResult[];
  readonly summary: string;
}

/**
 * Reuses `InventoryTransactionEngine` to contrast naive LWW balance overwrite
 * against movement-based authoritative validation (`APP-011`, `APP-013`).
 */
export function runInventoryComparisonScenario(input: {
  readonly initialStock: number;
  readonly deviceASale: number;
  readonly deviceBSale: number;
  readonly strategy: InventorySyncStrategy;
}): InventoryComparisonScenarioResult {
  const initialStock = Math.max(0, Math.floor(input.initialStock));
  const aSale = Math.max(0, Math.floor(input.deviceASale));
  const bSale = Math.max(0, Math.floor(input.deviceBSale));
  const aProv = initialStock - aSale;
  const bProv = initialStock - bSale;

  if (input.strategy === 'naive_overwrite') {
    const finalStock = bProv;
    return {
      strategy: 'naive_overwrite',
      initialStock,
      deviceASale: aSale,
      deviceBSale: bSale,
      deviceAProvisional: aProv,
      deviceBProvisional: bProv,
      deviceAStatus: aSale > 0 ? 'overwritten' : 'accepted',
      deviceBStatus: 'accepted',
      finalStock,
      lostSaleCount: aSale > 0 ? 1 : 0,
      oversold: finalStock < 0,
      invariants: [
        {
          invariantId: 'inventory.no_lost_updates',
          domainType: 'inventory',
          severity: 'critical',
          status: aSale > 0 ? 'FAIL' : 'PASS',
          expected: 'Both valid sales reflected in stock balance',
          actual: aSale > 0 ? `Device A sale (${aSale}) overwritten by Device B` : 'No lost update',
          evaluationBoundary: 'naive_lww_simulation',
          evidenceRefs: ['device-a', 'device-b'],
        },
      ],
      summary:
        aSale > 0
          ? `Device B's last write (${bProv}) silently overwrote Device A's sale of ${aSale} units.`
          : `Final balance set to ${finalStock} units via overwrite.`,
    };
  }

  const engine = new InventoryTransactionEngine(false);
  const now = '2026-12-28T00:00:00.000Z';
  const baseCmd = {
    workspaceId: 'ws-example-inv',
    projectId: 'proj-example-inv',
    collectionId: 'stock_movements',
    domainType: 'inventory' as const,
    schemaVersion: 1,
    createdAt: now,
  };

  if (initialStock > 0) {
    engine.execute({
      ...baseCmd,
      commandId: 'cmd-init',
      operationId: 'op-init',
      deviceId: 'warehouse-root',
      commandType: 'inventory.receive',
      payload: { productId: 'sku-widget', warehouseId: 'wh-main', quantity: initialStock },
    });
  }

  const resA =
    aSale > 0
      ? engine.execute({
          ...baseCmd,
          commandId: 'cmd-sale-a',
          operationId: 'op-sale-a',
          deviceId: 'device-a',
          commandType: 'inventory.sell',
          payload: { productId: 'sku-widget', warehouseId: 'wh-main', quantity: aSale },
        })
      : null;

  const resB =
    bSale > 0
      ? engine.execute({
          ...baseCmd,
          commandId: 'cmd-sale-b',
          operationId: 'op-sale-b',
          deviceId: 'device-b',
          commandType: 'inventory.sell',
          payload: { productId: 'sku-widget', warehouseId: 'wh-main', quantity: bSale },
        })
      : null;

  const finalStock = engine.getPosition('sku-widget', 'wh-main', 'authoritative').onHand;
  const aStatus = resA?.receipt.status === 'rejected' ? 'rejected' : 'accepted';
  const bStatus = resB?.receipt.status === 'rejected' ? 'rejected' : 'accepted';
  const invariants = evaluateInventoryInvariants(engine, {
    evaluationBoundary: 'authoritative_movement_engine',
  });

  const summary =
    aStatus === 'accepted' && bStatus === 'accepted'
      ? `Both sales accepted (${aSale} + ${bSale}). Authoritative stock converged to ${finalStock} units.`
      : `Overselling prevented: Device A ${aStatus}, Device B ${bStatus}. Authoritative stock remained ${finalStock} units without clamping.`;

  return {
    strategy: 'validated_movements',
    initialStock,
    deviceASale: aSale,
    deviceBSale: bSale,
    deviceAProvisional: aProv,
    deviceBProvisional: bProv,
    deviceAStatus: aStatus,
    deviceBStatus: bStatus,
    finalStock,
    lostSaleCount: 0,
    oversold: finalStock < 0,
    invariants,
    summary,
  };
}

export interface TaskCollaborationScenarioResult {
  readonly mode: 'non_overlapping' | 'overlapping_title';
  readonly outcome: 'merged' | 'conflict';
  readonly mergedTask: Record<string, unknown> | null;
  readonly conflictCount: number;
  readonly detail: string;
}

/**
 * Reuses `mergeConcurrentTaskEdits` to demonstrate disjoint merge vs overlapping conflict.
 */
export function runTaskCollaborationScenario(
  mode: 'non_overlapping' | 'overlapping_title',
): TaskCollaborationScenarioResult {
  const base: TaskRecord = {
    id: 'task-shared-1',
    title: 'Prepare project',
    description: 'Finalize offline sync review',
    status: 'todo',
    priority: 'medium',
    assignee: 'alice',
    completed: false,
  };
  const local: TaskRecord =
    mode === 'non_overlapping'
      ? { ...base, priority: 'high' }
      : { ...base, title: 'Prepare release v1' };
  const remote: TaskRecord =
    mode === 'non_overlapping'
      ? { ...base, completed: true }
      : { ...base, title: 'Prepare architecture review' };

  const merge = mergeConcurrentTaskEdits(base, local, remote);
  if (!merge.fullyMerged) {
    return {
      mode,
      outcome: 'conflict',
      mergedTask: null,
      conflictCount: merge.unresolvedPaths.length,
      detail: `Overlapping conflict on ${merge.unresolvedPaths.join(', ')}. Explicit resolution required.`,
    };
  }
  return {
    mode,
    outcome: 'merged',
    mergedTask: merge.proposedPayload,
    conflictCount: 0,
    detail: 'Disjoint edits merged cleanly (priority=high, completed=true).',
  };
}

export interface LedgerLostAckScenarioResult {
  readonly currency: 'INR';
  readonly openingMinor: string;
  readonly expenseMinor: string;
  readonly firstPostStatus: string;
  readonly retryStatus: string;
  readonly reversalStatus: string | null;
  readonly postedTransactionCount: number;
  readonly cashBalanceMinor: string;
  readonly expenseBalanceMinor: string;
  readonly unbalancedRejected: boolean;
  readonly invariants: readonly DomainInvariantResult[];
  readonly transactions: readonly JournalTransactionRecord[];
}

/**
 * Executes the Phase 34 ₹5,000 lost-acknowledgement financial scenario using exact BigInt minor units.
 */
export function runLedgerLostAckScenario(options?: {
  readonly applyReversal?: boolean;
}): LedgerLostAckScenarioResult {
  const ledger = new FinancialLedgerEngine();
  ledger.registerAccount({
    accountId: 'acct-cash',
    name: 'Cash',
    currency: 'INR',
    kind: 'asset',
    allowNegativeBalance: false,
  });
  ledger.registerAccount({
    accountId: 'acct-equity',
    name: 'Opening Equity',
    currency: 'INR',
    kind: 'equity',
    allowNegativeBalance: true,
  });
  ledger.registerAccount({
    accountId: 'acct-expense',
    name: 'Operating Expense',
    currency: 'INR',
    kind: 'expense',
    allowNegativeBalance: true,
  });

  const baseCmd = {
    workspaceId: 'ws-example-ledger',
    projectId: 'proj-example-ledger',
    deviceId: 'device-finance-1',
    collectionId: 'journal_transactions',
    domainType: 'financial-ledger' as const,
    schemaVersion: 1,
    createdAt: '2026-12-28T00:00:00.000Z',
  };

  // Opening balance: ₹10,000.00 = 1,000,000 paise
  ledger.post({
    ...baseCmd,
    commandId: 'cmd-open',
    operationId: 'op-open',
    commandType: 'ledger.opening-balance',
    payload: {
      currency: 'INR',
      description: 'Synthetic opening capital',
      entries: [
        { accountId: 'acct-cash', direction: 'debit', amountMinor: '1000000' },
        { accountId: 'acct-equity', direction: 'credit', amountMinor: '1000000' },
      ],
    },
  });

  // Unbalanced entry MUST be rejected
  const unbalanced = ledger.post({
    ...baseCmd,
    commandId: 'cmd-bad',
    operationId: 'op-bad',
    commandType: 'ledger.withdrawal',
    payload: {
      currency: 'INR',
      description: 'Invalid unbalanced draft',
      entries: [
        { accountId: 'acct-expense', direction: 'debit', amountMinor: '500000' },
        { accountId: 'acct-cash', direction: 'credit', amountMinor: '400000' },
      ],
    },
  });

  // Balanced ₹5,000.00 expense (500,000 paise)
  const expenseCmd = {
    ...baseCmd,
    commandId: 'cmd-exp-5000',
    operationId: 'op-exp-5000',
    commandType: 'ledger.withdrawal',
    payload: {
      currency: 'INR',
      description: 'Office hardware purchase (synthetic)',
      entries: [
        { accountId: 'acct-expense', direction: 'debit' as const, amountMinor: '500000' },
        { accountId: 'acct-cash', direction: 'credit' as const, amountMinor: '500000' },
      ],
    },
  };
  const firstPost = ledger.post(expenseCmd);
  // Simulate lost acknowledgement & retry with identical immutable operationId
  const retryPost = ledger.post(expenseCmd);

  let reversalStatus: string | null = null;
  if (options?.applyReversal && firstPost.transaction) {
    const rev = ledger.reverse({
      commandId: 'cmd-rev-5000',
      operationId: 'op-rev-5000',
      workspaceId: baseCmd.workspaceId,
      projectId: baseCmd.projectId,
      deviceId: baseCmd.deviceId,
      collectionId: baseCmd.collectionId,
      originalTransactionId: firstPost.transaction.transactionId,
      reason: 'Duplicate invoice reversed explicitly',
      reversedAt: '2026-12-28T01:00:00.000Z',
    });
    reversalStatus = rev.receipt.status;
  }

  return {
    currency: 'INR',
    openingMinor: '1000000',
    expenseMinor: '500000',
    firstPostStatus: firstPost.receipt.status,
    retryStatus: retryPost.receipt.status,
    reversalStatus,
    postedTransactionCount: ledger.listTransactions().length,
    cashBalanceMinor: ledger.getAccount('acct-cash')?.balanceMinor ?? '0',
    expenseBalanceMinor: ledger.getAccount('acct-expense')?.balanceMinor ?? '0',
    unbalancedRejected: unbalanced.receipt.status === 'rejected',
    invariants: evaluateLedgerInvariants(ledger, 'INR', {
      evaluationBoundary: 'lost_ack_recovery_demo',
    }),
    transactions: ledger.listTransactions(),
  };
}

export function runNoteConflictScenario(overlapping: boolean): {
  readonly hasBodyConflict: boolean;
  readonly overlappingPaths: readonly string[];
  readonly note: string;
} {
  const base: NoteRecord = {
    id: 'note-1',
    title: 'Architecture Notes',
    body: 'Initial draft paragraph.',
    tags: ['sync'],
  };
  const local: NoteRecord = overlapping
    ? { ...base, body: 'Edited offline on laptop.' }
    : { ...base, title: 'Architecture Notes v2' };
  const remote: NoteRecord = { ...base, body: 'Edited offline on tablet.' };
  return detectNoteBodyConflict(base, local, remote);
}
