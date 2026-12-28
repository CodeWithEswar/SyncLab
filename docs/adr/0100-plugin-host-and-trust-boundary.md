# ADR-0100: Controlled Local Plugin Host & Trust Boundary

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 31 — Public Sync SDK

## Context

Teams want structured telemetry, logging, and diagnostics hooks without granting plugins access to raw database handles, auth tokens, or mutable global singletons.

## Decision

1. `PluginHost` reuses `DependencyGraph` and `topologicalSort` from `@synclab/algorithms` to reject duplicates, detect dependency cycles, activate plugins deterministically, roll back already-activated plugins on required setup failures, and dispose in reverse dependency order.
2. Subscriber exceptions are isolated so noisy listeners never interrupt core mutations or disposal.
3. Documentation explicitly notes that locally installed JS plugins execute with application-level privileges; `PluginContext` is an API boundary, **not** a security sandbox (`SDK-014`, `SDK-015`).

## Consequences

- Prevents accidental tight coupling and lifecycle leaks while avoiding false sandboxing claims.
