# ADR-0065: Consistency Engine Placement, Explicit Modes & Cross-Runtime SHA-256

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 20 — Distributed Consistency & Convergence Engine

## Context

Phase 20 needs pure deterministic canonical hashing, Merkle tree structures, set reconciliation, and orchestration of verification, quiescence, divergence classification, invariants, and anti-entropy planning without duplicating existing packages or bloating the monorepo with redundant build targets.

## Decision

1. Place pure zero-dependency hashing (`hashing/`), Merkle trees (`merkle/`), and comparison/reconciliation algorithms (`consistency/`) inside **`@synclab/algorithms`**.
2. Place `ConsistencyEngine`, quiescence evaluation, built-in invariant registry, and `buildReconciliationPlan` inside **`@synclab/core/src/consistency/`** (matching Phases 16–19's `clocks/`, `conflicts/`, `resolution/`, and `crdt/` placement).
3. Use standard Web Crypto `globalThis.crypto.subtle.digest('SHA-256', ...)` over UTF-8 canonical JSON with domain-separation prefixes (`synclab.record-state.v1`, `synclab.collection-state.v1`, `synclab.project-state.v1`, `synclab.merkle-leaf.v1`, `synclab.merkle-node.v1`, `synclab.merkle-empty.v1`) so hashes match bit-for-bit across Node.js 24 and modern browsers (`CONS-015`).
4. Distinguish five explicit comparison modes (`authoritative-replica-state`, `local-working-state`, `crdt-internal-state`, `projected-application-state`, `replication-metadata`) and never treat equal projected CRDT values as proof of internal CRDT equivalence (`CONS-004`).

## Consequences

- Keeps the monorepo at 13 clean workspace projects with zero circular dependencies.
- Reuses existing TypeScript/ESLint/Vitest pipelines and Web Crypto across Node and browser runtimes.
- State hashes serve as integrity evidence for canonical input only — never as signatures or authorization proof.
