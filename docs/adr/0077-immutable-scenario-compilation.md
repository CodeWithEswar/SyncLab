# ADR-0077: Immutable Scenario Compilation & Dependency Ordering

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 24 — Chaos Engineering Studio

## Context

Editing a chaos scenario while an experiment is executing corrupts auditability and produces non-reproducible verdicts. Similarly, overlapping action dependencies can introduce cycles if unvalidated.

## Decision

1. Compile declarative `ChaosScenarioV1` inputs via **`compileChaosScenario()`** (`@synclab/core/src/chaos/compiler.ts`) into immutable **`CompiledExecutionPlan`** snapshots carrying a canonical SHA-256 `planFingerprint` (`CHAOS-002`, `005`, `006`).
2. Reuse existing **`DependencyGraph.detectCycle()`** (`O(V + E)`) and Kahn's **`topologicalSort()`** (`O((V + E) log V)`) ordered by `(startOffsetMs, actionId)`.
3. Reject dynamic SQL, shell, JavaScript, prototype keys, cross-tenant scopes, and unauthorized target devices (`CHAOS-003`, `009`, `033`).

## Consequences

- Editing a draft scenario can never alter an active run's execution plan.
- Reproducible experiments share identical `planFingerprint` values regardless of input action order.
