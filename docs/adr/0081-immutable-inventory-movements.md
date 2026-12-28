# ADR-0081: Immutable Inventory Movements & Authoritative Constraints

- **Status:** Accepted (Phase 25)
- **Date:** 2026-12-28

## Context

Representing inventory sales as LWW quantity replacements silently loses concurrent offline sales (`100 - 10` vs `100 - 20` converging to `80` instead of `70`) and hides overselling.

## Decision

1. Model all stock changes as immutable `StockMovementRecord` entries (`receive`, `sell`, `adjust`, `transfer`, `reserve`, `release-reservation`, `fulfill-reservation`, `reverse-movement`) using exact safe integer quantities (`DATA-010`, `DATA-016`).
2. Execute warehouse transfers as atomic paired movements inside one transaction conserving total stock.
3. Reject concurrent overselling explicitly with structured receipts — never silently clamp stock to zero.
4. Clearly label offline local stock as provisional until authoritative validation completes.

## Consequences

Materialized projections always reconcile against immutable movements, and duplicate operation retries return `duplicate` without double-subtracting stock.
