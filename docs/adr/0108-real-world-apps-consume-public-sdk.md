# ADR-0108: Real-World Examples Consume Public SDK & React Contracts

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 34 — Real-World Applications

## Context

Building separate sync stacks inside each example application hides contract gaps and creates maintenance drift.

## Decision

1. All Phase 34 interactive examples under `/examples` consume `@synclab/sdk`, `@synclab/react` (`SyncProvider`, `useCollection`, `useMutation`, `useSyncActions`, `useSyncStatus`), and existing `@synclab/core` domain engines (`APP-001`, `APP-002`).
2. Example data is strictly synthetic and isolated from user workspaces (`APP-018`, `APP-019`).

## Consequences

- Proves `@synclab/sdk` and `@synclab/react` ergonomics against genuine business domains with zero duplicated sync code.
