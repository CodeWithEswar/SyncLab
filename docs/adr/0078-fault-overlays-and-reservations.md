# ADR-0078: Experiment-Owned Fault Overlays & Exclusive Target Reservations

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 24 — Chaos Engineering Studio

## Context

When multiple chaos actions or overlapping experiments touch the same device, blindly restoring an older policy snapshot can remove unrelated active faults or corrupt sibling runs.

## Decision

1. Manage experiment-owned fault policies through **`FaultOverlayRegistry`** keyed by `(overlayId, runId, deviceId, priority)` (`CHAOS-022`). Removing one run's overlays preserves every other active overlay.
2. Reserve target devices exclusively via **`ChaosExperimentRunner.reserveDevices()`** so overlapping experiments targeting the same device fail fast (`CHAOS-023`).
3. Provide **`emergencyStop(runId)`** that bumps `executionGeneration`, removes owned overlays, releases reservations, and **never** resets databases or outboxes (`CHAOS-020`, `021`, `024`, `032`).

## Consequences

- Disjoint experiments can run concurrently without interfering with one another.
- Emergency stop is instant, non-destructive, and auditable.
