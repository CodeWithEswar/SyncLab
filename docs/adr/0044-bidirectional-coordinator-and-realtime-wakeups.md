# ADR-0044: Unified Bidirectional Coordinator & Realtime Wake-Up Semantics

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 12 — Incremental Pull & Bidirectional Synchronization

## Context

Separate push and pull loops race on account/workspace switches and duplicate network traffic under bursty Realtime notifications.

## Decision

1. Coordinate `push_only`, `pull_only`, `bidirectional`, `bootstrap`, and `recovery` through a single `BidirectionalSyncCoordinator`.
2. Rotate `executionGeneration` immediately on sign-out, account switch, or workspace/project switch (`INT-010`), aborting in-flight requests and discarding stale async responses.
3. Treat Realtime notifications exclusively as coalesced wake-up signals via `RealtimeWakeupCoalescer` (`PULL-002`, `PULL-024`) — never mutating local records from broadcast payloads.

## Consequences

- Eliminates competing sync loops and cross-account async contamination.
