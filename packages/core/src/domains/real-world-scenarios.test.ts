import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  runInventoryComparisonScenario,
  runLedgerLostAckScenario,
  runNoteConflictScenario,
  runTaskCollaborationScenario,
} from './real-world-scenarios.js';

describe('Phase 34 — Real-World Applications (Inventory, Tasks, Ledger, Notes)', () => {
  it('converges valid sales (100 -> 70), exposes naive LWW overwrite (80), and blocks overselling (80 + 40)', () => {
    const naive = runInventoryComparisonScenario({
      initialStock: 100,
      deviceASale: 10,
      deviceBSale: 20,
      strategy: 'naive_overwrite',
    });
    expect(naive.finalStock).toBe(80);
    expect(naive.lostSaleCount).toBe(1);
    expect(naive.invariants[0]?.status).toBe('FAIL');

    const valid = runInventoryComparisonScenario({
      initialStock: 100,
      deviceASale: 10,
      deviceBSale: 20,
      strategy: 'validated_movements',
    });
    expect(valid.finalStock).toBe(70);
    expect(valid.deviceAStatus).toBe('accepted');
    expect(valid.deviceBStatus).toBe('accepted');
    expect(valid.invariants.every((i) => i.status === 'PASS')).toBe(true);

    const oversell = runInventoryComparisonScenario({
      initialStock: 100,
      deviceASale: 80,
      deviceBSale: 40,
      strategy: 'validated_movements',
    });
    expect(oversell.deviceAStatus).toBe('accepted');
    expect(oversell.deviceBStatus).toBe('rejected');
    expect(oversell.finalStock).toBe(20);
    expect(oversell.oversold).toBe(false);
    expect(oversell.invariants.every((i) => i.status === 'PASS')).toBe(true);
  });

  it('merges disjoint task edits (priority=high, completed=true) and flags overlapping title edits', () => {
    const merged = runTaskCollaborationScenario('non_overlapping');
    expect(merged.outcome).toBe('merged');
    expect(merged.mergedTask?.['priority']).toBe('high');
    expect(merged.mergedTask?.['completed']).toBe(true);

    const conflict = runTaskCollaborationScenario('overlapping_title');
    expect(conflict.outcome).toBe('conflict');
    expect(conflict.conflictCount).toBeGreaterThan(0);
  });

  it('executes ₹5,000 double-entry ledger lost-ack recovery idempotently and supports compensating reversals', () => {
    const res = runLedgerLostAckScenario();
    expect(res.unbalancedRejected).toBe(true);
    expect(res.firstPostStatus).toBe('accepted');
    expect(res.retryStatus).toBe('duplicate');
    expect(res.postedTransactionCount).toBe(2); // opening + single ₹5,000 expense
    expect(res.cashBalanceMinor).toBe('500000');
    expect(res.expenseBalanceMinor).toBe('500000');
    expect(res.invariants.every((i) => i.status === 'PASS')).toBe(true);

    const reversed = runLedgerLostAckScenario({ applyReversal: true });
    expect(reversed.reversalStatus).toBe('accepted');
    expect(reversed.postedTransactionCount).toBe(3);
    expect(reversed.cashBalanceMinor).toBe('1000000');
    expect(reversed.expenseBalanceMinor).toBe('0');
    expect(reversed.invariants.every((i) => i.status === 'PASS')).toBe(true);
  });

  it('detects overlapping note body conflicts conservatively without claiming sequence CRDTs', () => {
    expect(runNoteConflictScenario(false).hasBodyConflict).toBe(false);
    const conflict = runNoteConflictScenario(true);
    expect(conflict.hasBodyConflict).toBe(true);
    expect(conflict.overlappingPaths).toContain('/body');
  });

  it('property-based: validated inventory never goes negative across arbitrary concurrent sale pairs', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 1, max: 500 }),
        fc.integer({ min: 1, max: 500 }),
        (initial, a, b) => {
          const res = runInventoryComparisonScenario({
            initialStock: initial,
            deviceASale: a,
            deviceBSale: b,
            strategy: 'validated_movements',
          });
          expect(res.finalStock).toBeGreaterThanOrEqual(0);
          expect(res.oversold).toBe(false);
          expect(res.invariants.every((i) => i.status === 'PASS')).toBe(true);
        },
      ),
      { numRuns: 50 },
    );
  });
});
