# ADR-0055: Separation of Logical Clocks, Revisions & Legacy Metadata

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 16 — Distributed Logical Clock Engine

## Context

Collapsing logical timestamps, database revisions, and pull checkpoints into a single field causes subtle correctness bugs, and backfilling synthetic zero vectors into legacy records fabricates false causal histories.

## Decision

1. Keep `local_revision`, `server_revision`, `change_log.sequence`, sync checkpoint cursors, execution journal sequences, and logical clocks strictly separate (`CLK-021`).
2. Add nullable causal columns (`clock_version`, `causal_context`, `replica_id`) in PostgreSQL migration `20261228180000_phase16_causal_metadata.sql` with **zero fabricated backfills** (`CLK-024`).
3. Represent missing/incomplete legacy metadata as `unknown` and cross-domain comparisons as `incompatible` inside `CausalityEngine` (`CLK-005`, `CLK-006`).

## Consequences

- Historical compatibility preserved honestly; Phase 17 conflict detection receives unambiguous causal evidence.
