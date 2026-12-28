# ADR-0092: Immutable Experiment Forking & Declarative Breakpoints

- **Status:** Accepted (Phase 28)
- **Date:** 2026-12-28

## Context

Exploring alternative resolutions or network conditions must not overwrite parent experiment history, and arbitrary JavaScript breakpoint expressions create code-execution risks.

## Decision

1. `forkExperiment()` copies shared events `<= forkBoundarySequence` into a new `experimentId` referencing `parentExperimentId`, leaving parent history strictly immutable (`TIME-018`, `TIME-019`).
2. `evaluateDeclarativeBreakpoint()` evaluates only typed field/operator predicates (`sequence`, `category`, `source`, `lostAckPending`) with zero `eval` or `Function` constructors.

## Consequences

Forked experiments stay completely isolated from both parent records and live workspace databases.
