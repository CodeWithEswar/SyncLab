# ADR-0101: Packaging, Export Maps & Authorized Publishing Gate

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 31 — Public Sync SDK

## Context

Publishing internal monorepo files, test databases, or secrets wastes consumer bandwidth and creates supply-chain risk.

## Decision

1. `packages/sdk/package.json` uses ESM-only `"exports"` (`.` and `./testing`), `"sideEffects": false`, and a strict `"files": ["dist", "README.md"]` allowlist (`SDK-021`).
2. `private: true` remains enforced during Phase 31 until explicit release authorization (`SDK-029`).
3. `npm pack --dry-run` / `npm pack` tarball inspection and clean external consumer import verification are mandatory before claiming release readiness (`SDK-023`).

## Consequences

- Prevents accidental publication and verifies external ESM resolution outside workspace symlinks.
