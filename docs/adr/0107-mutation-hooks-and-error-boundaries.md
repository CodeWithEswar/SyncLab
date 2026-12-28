# ADR-0107: Local-First Mutation Hooks & Error Boundary Separation

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 33 — React Integration SDK

## Context

Mixing render exceptions with operational network failures causes transient offline errors to tear down entire views or invite destructive database resets.

## Decision

1. `useMutation()` commits directly through `@synclab/sdk` durable local mutations with an in-flight duplicate-click ref guard, surfacing validation/storage errors as hook state while keeping network outcomes distinct (`RCT-012`–`015`).
2. `SyncErrorBoundary` handles rendering exceptions only and never clears local storage or outboxes on reset.

## Consequences

- Offline local editing remains usable during transport outages and error recovery never loses pending writes.
