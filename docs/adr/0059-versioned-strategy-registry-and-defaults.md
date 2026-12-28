# ADR-0059: Versioned Strategy Registry & Conservative Manual Default

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 18 — Advanced Conflict Resolution Engine

## Context

Automatic conflict resolution without explicit policy opt-in risks silently discarding financial or inventory mutations, and falling back to last-write-wins hides unsupported strategies.

## Decision

1. Register all strategies explicitly by `id@version` inside `ResolutionStrategyRegistry` (`RES-002`).
2. Default to `DEFAULT_CONSERVATIVE_POLICY`: `manual-resolution`, `automaticResolutionEnabled: false`, `allowLwwOnDomainSensitive: false`, `allowClientWinsOverride: false`, `allowNegativeInventory: false`, `deletionPolicy: 'manual-review'`.
3. Fail closed (`unsupported`) on unknown strategy versions; never silently fall back to LWW (`RES-033`).
4. Prohibit arbitrary client-provided executable strategy code (`RES-029`).

## Consequences

- Safe-by-default resolution behavior across sensitive domains with full auditability.
