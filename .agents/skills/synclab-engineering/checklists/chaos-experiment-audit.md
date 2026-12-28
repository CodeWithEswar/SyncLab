# Chaos Experiment, Scenario Compiler & Assertion Integrity Audit Checklist

Use alongside [`chaos-engineering-architecture.md`](../references/chaos-engineering-architecture.md) (`CHAOS-001`–`CHAOS-035`).

## Scenario Safety & Compilation

- [ ] Scenarios are declarative JSON — zero dynamic SQL, shell, JS, or external URLs (`CHAOS-002`, `003`).
- [ ] Cyclic action dependencies rejected using `DependencyGraph.detectCycle()` (`O(V + E)`).
- [ ] Execution plans are immutable snapshots with canonical SHA-256 fingerprints (`CHAOS-005`, `006`).
- [ ] Resource budgets (`maxActions`, `maxOperations`, `maxDurationMs`) enforced before and during execution (`CHAOS-004`).

## Isolation, Overlays & Emergency Stop

- [ ] Exclusive target device reservation prevents concurrent interfering experiments (`CHAOS-023`).
- [ ] Experiment-owned fault overlays leave unrelated device policies intact when removed (`CHAOS-022`).
- [ ] Emergency stop bumps execution generation, cancels undispatched work, preserves uncertain outcomes, removes owned overlays, and never resets DBs or outboxes (`CHAOS-020`, `021`, `024`, `032`).

## Assertions, Verdicts & Reporting

- [ ] Missing required evidence returns `inconclusive` or `blocked` — never `passed` (`CHAOS-016`, `017`).
- [ ] Any failed `critical` or `required` assertion produces `failed` verdict (`CHAOS-016`).
- [ ] Reports clearly label execution mode (`deterministic_simulation` vs `live_laboratory`) (`CHAOS-019`, `025`).
- [ ] Chaos Studio reuses `@synclab/ui` Graphite primitives and provides accessible non-drag timeline alternatives.
