# Case Study: Financial Ledger Integrity & Lost-Ack Recovery

- **Engine:** `FinancialLedgerEngine` (`packages/core/src/domains/financial-ledger.ts`)
- **Runner:** `runLedgerLostAckScenario()`

## Scenario

An office expense of **₹5,000.00** (`500000` paise) is debited to `acct-expense` and credited to `acct-cash` from a `1,000,000` paise opening balance. A network drop hides the server's acknowledgement, forcing a retry with the **exact same immutable `operationId` (`op-exp-5000`)**.

## Verified Guarantees

1. Unbalanced drafts (`500000` vs `400000`) are rejected before mutation.
2. Initial balanced posting commits (`status: 'accepted'`).
3. Retry with identical `operationId` returns `status: 'duplicate'` — **only 1 expense transaction** exists (`cash=500000`, `expense=500000`).
4. Explicit compensating reversal restores `cash=1000000`, `expense=0` while preserving original history immutably (`status: 'reversed'`).

## Limitation

Educational double-entry simulation only — not a banking, payment-processing, or certified accounting product.
