# ADR-0109: Movement-Based Inventory & Immutable Double-Entry Ledger

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 34 — Real-World Applications

## Context

Last-write-wins balance overwrites silently lose concurrent offline sales and violate non-negative stock rules. Floating-point money corrupts trial balances and hides duplicate postings.

## Decision

1. Inventory derives stock projections from immutable integer movements (`InventoryTransactionEngine`), rejecting overselling without clamping (`APP-011`, `APP-013`).
2. Financial Ledger uses exact `BigInt` minor-unit strings (`FinancialLedgerEngine`), enforces debit === credit atomically, preserves immutable posted transactions, deduplicates retries by `operationId`, and applies explicit compensating reversals (`APP-007`–`010`, `APP-016`).

## Consequences

- Business invariants hold even under concurrent offline edits, retries, and lost acknowledgements.
