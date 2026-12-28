# ADR 0117: Seeded Model-Based Property Testing & Three-Device WAL Reliability Suite

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 38 (Quality & Reliability Engineering)

## Context

Example-based unit tests alone can miss edge cases in CRDT merges, queue state transitions, cache tenant scoping, adaptive batch sizing, and real file-backed restart durability.

## Decision

Add deterministic `fast-check` tests (`seed = 20261228`) in `packages/core/src/quality/model-based.test.ts` alongside a real three-device file-backed WAL SQLite reliability test in `packages/sqlite-adapter/src/node/three-device-reliability.integration.test.ts` that closes and reopens Device A's SQLite file, injects 3× duplicate delivery, and asserts exact authoritative stock settlement (`70`) and zero lost pending operations.

## Consequences

- Deterministic reproducible counterexamples if any algebraic law, transition, tenant-isolation, or durability invariant regresses.
- Explicit separation between educational simulations (`simulateDuplicateDeliveryInventory`) and real WAL SQLite integration tests (`QA-007`).
