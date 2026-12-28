# Case Study: Offline Inventory & Overselling Prevention

- **Engine:** `InventoryTransactionEngine` (`packages/core/src/domains/inventory.ts`)
- **Runner:** `runInventoryComparisonScenario()` (`packages/core/src/domains/real-world-scenarios.ts`)

## Problem

When Device A sells 10 units and Device B sells 20 units offline from an initial stock of 100, naive last-write-wins balance overwrite sets stock to `80` and silently loses Device A's sale. Worse, when A sells 80 and B sells 40, total demand (120) exceeds supply (100).

## Architecture

1. Represent sales, receipts, transfers, and adjustments as immutable integer **stock movements**.
2. Derive on-hand balances from the movement log and verify via `reconcileProjections()`.
3. Enforce `allowNegativeStock = false` authoritatively so overselling rejects the conflicting sale without clamping.

## Verified Evidence & Limitations

- `100 - 10 - 20` converges to `70` (naive overwrite yields `80` with `lostSaleCount = 1`).
- `100 - 80 - 40` accepts Device A (`20` remaining) and rejects Device B without negative stock.
- Verified with `fast-check` PBT (50 random concurrent sale pairs, all `finalStock >= 0`).
- **Limitation:** Executed in-memory/Node tests; live multi-device PostgreSQL concurrency validation requires provisioned `DATABASE_URL`.
