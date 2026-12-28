# ADR-0008: Deferred Implementation of Future Packages

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** Repository structure across Phases 01–40

## Context

The target SyncLab architecture spans 4 apps and 14 packages. Scaffolding empty packages, placeholder exports, or unused dependencies in Phase 01 adds noise, slows installs/builds, and risks disguising unimplemented code as active modules.

## Decision

Initialize **only** workspaces required for Phase 01 (`packages/config`, `apps/web`, `apps/api`). Document planned apps and packages in `docs/architecture/overview.md` and create each package when its implementation phase begins.

## Alternatives Considered

1. **Scaffold all 18 workspaces immediately with stub files:** Creates dead code, unnecessary dependencies, and misleading build/test green signals.

## Consequences & Trade-Offs

- **Positive:** Lean, fast, honest baseline; zero unused dependencies or fake stubs.
- **Negative / Risks:** Contributors must consult `docs/architecture/overview.md` to confirm planned names and boundaries before creating new packages.

## Verification Plan

Phase 01 repository audit confirms only `@synclab/config`, `@synclab/web`, and `@synclab/api` exist under `apps/` and `packages/`.
