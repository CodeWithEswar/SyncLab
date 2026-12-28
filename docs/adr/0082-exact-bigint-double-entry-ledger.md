# ADR-0082: Exact BigInt Minor-Unit Double-Entry Financial Ledger

- **Status:** Accepted (Phase 25)
- **Date:** 2026-12-28

## Context

JavaScript IEEE-754 floating-point arithmetic introduces rounding defects (`0.1 + 0.2 !== 0.3`), and assuming every currency uses 2 decimal places corrupts `JPY` (0) and `KWD`/`BHD` (3). Direct mutable balance updates destroy financial auditability.

## Decision

1. Store and compute all authoritative monetary amounts using `BigInt` integer minor units serialized as strings with explicit ISO currency codes and per-currency decimal scales (`DATA-012`, `DATA-013`).
2. Enforce balanced double-entry posting (`sum(debits) === sum(credits)`, ≥2 positive entries, single currency per transaction).
3. Keep posted journal entries strictly immutable; perform corrections only via compensating reversal transactions (`DATA-014`, `DATA-015`).
4. Enforce idempotency strictly by logical `operationId` (Phase 13), never by amount/account coincidence.

## Consequences

Lost-acknowledgement retries return the original receipt with zero double-posting. Laboratory simulation notice applies (`DATA-033`).
