# ADR-0111: Real Algorithm Execution in Academy Visualizers

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 35 — Developer Documentation

## Context

Re-implementing simplified math inside documentation UIs diverges from actual production engine behavior and hides subtle `BigInt` or bounds rules.

## Decision

1. The Lamport Logical Clock Playground calls `tickLamport()` and `observeLamport()` directly from `@synclab/algorithms` (`DOC-018`).
2. Documentation explicitly states that scalar Lamport ordering (`L(A) < L(B)`) does not prove causality.

## Consequences

- Interactive learning reflects exact repository code and guarantees.
