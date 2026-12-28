# Consistency, Hashing, Merkle & Reconciliation Audit Checklist

Use alongside [`distributed-consistency.md`](../references/distributed-consistency.md) (`CONS-001`–`CONS-037`).

## Hashing & Canonicalization

- [ ] Deterministic UTF-16 key ordering and `-0` normalization used across runtimes (`CONS-015`).
- [ ] Domain-separated prefixes distinguish record, collection, project, Merkle leaf, and Merkle node hashes.
- [ ] Missing record, empty object, `null`, tombstone, and active record produce distinct fingerprints (`CONS-016`).
- [ ] Prototype keys (`__proto__`, `constructor`, `prototype`) and non-finite numbers are rejected.
- [ ] Fingerprints are not treated as cryptographic signatures or authorization proof.

## Merkle Tree & Comparison

- [ ] Fixed deterministic key-prefix partitioning used instead of unstable positional splits (`CONS-024`).
- [ ] Empty tree, single leaf, duplicate record rejection, and bounded depth/nodes verified.
- [ ] Comparison supports cancellation (`AbortSignal`) and execution budgets (`CONS-025`).
- [ ] Matching branches are excluded without claiming worst-case comparison is always logarithmic.

## Consistency, Quiescence & Invariants

- [ ] Outcomes use explicit discriminated status unions (`equivalent`, `expected_lag`, `pending_local_changes`, `divergent`, `incompatible`, `integrity_violation`, `inconclusive`, `unavailable`, `stale`), never a single boolean.
- [ ] Equal record counts (`CONS-003`) and equal projected CRDT values (`CONS-004`) are never reported as full equivalence.
- [ ] Expected lag and pending offline work are distinguished from corruption (`CONS-008`, `CONS-009`, `CONS-030`).
- [ ] Domain invariants are evaluated separately via trusted evaluators only (no dynamic JS execution, `CONS-033`).
- [ ] Unknown or unavailable state is never classified as consistent (`CONS-014`).

## Reconciliation, Security & UI

- [ ] Verification is read-only over production records and never advances checkpoints (`CONS-017`, `CONS-021`).
- [ ] Cross-tenant comparisons and unauthorized payload disclosures are blocked (`CONS-027`, `CONS-028`).
- [ ] Pending immutable operations survive reconciliation (`CONS-020`); missing records never auto-delete (`CONS-022`).
- [ ] Historical verification reports are immutable; reverification creates a new run (`CONS-026`).
- [ ] Convergence Studio reuses `@synclab/ui` Graphite primitives, supports keyboard/screen-reader alternatives, and isolates the lab (`CONS-035`).
