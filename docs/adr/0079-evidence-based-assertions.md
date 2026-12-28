# ADR-0079: Evidence-Based Reliability Assertions & Honest Verdicts

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 24 — Chaos Engineering Studio

## Context

Missing telemetry or partial execution must never be silently interpreted as a passing reliability test.

## Decision

1. Restrict assertions to trusted registered evaluators (`no_duplicate_effects`, `no_lost_transactions`, `replica_convergence`, `inventory_equals`, `domain_non_negative`, `fault_overlays_cleaned`) — zero dynamic expressions (`CHAOS-003`, `018`).
2. Return **`inconclusive`** whenever required evidence is `null`/missing (`CHAOS-017`).
3. Derive overall verdict strictly: cancelled → `cancelled`; any failed critical/required → `failed`; any blocked → `blocked`; any inconclusive/not-evaluated → `inconclusive`; otherwise `passed` (`CHAOS-016`).
4. Label every report with its exact `executionMode` (`deterministic_simulation` vs `live_laboratory`) (`CHAOS-019`, `025`).

## Consequences

- Zero false-positive reliability reports.
- Clean separation between simulated verification and live PostgreSQL commits.
