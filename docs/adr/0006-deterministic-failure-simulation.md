# ADR-0006: Deterministic Failure Simulation

- **Status:** Accepted (Implementation deferred to simulation phases)
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/network-engine`, `packages/simulation-engine`, `packages/algorithms`

## Context

Distributed bugs (reordering, partitions, clock skew, lost ACKs) are nearly impossible to diagnose reliably when driven by wall-clock timers and unseeded `Math.random()`.

## Decision

Drive failure injection and virtual event scheduling with **seeded PRNGs** and **virtual clocks** completely decoupled from real wall-clock time. Isolate simulated fault injection strictly from production infrastructure.

## Alternatives Considered

1. **Wall-clock `setTimeout` + `Math.random()`:** Flaky tests, non-reproducible bug reports, slow CI runs.
2. **Injecting faults into live shared infrastructure:** Unacceptable availability risk to real users.

## Consequences & Trade-Offs

- **Positive:** Reproducible experiment replay by seed, fast CI chaos testing, safe isolation.
- **Negative / Risks:** Simulated models approximate but do not replace real-network E2E verification.

## Verification Plan

Same seed + same scenario must yield identical event traces and final state checksums in future simulation test suites.
