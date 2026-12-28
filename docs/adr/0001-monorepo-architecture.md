# ADR-0001: Monorepo Architecture with pnpm Workspaces and Turborepo

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** Repository root, all `apps/*` and `packages/*`

## Context

SyncLab comprises a web application, Fastify API, documentation site, CLI, developer SDK, pure protocol/algorithm libraries, conflict/network/simulation engines, and storage adapters that must share strict TypeScript contracts and evolve together across 40 phases.

## Decision

Use a single **pnpm workspaces** monorepo orchestrated by **Turborepo**, with pinned `packageManager` and committed `pnpm-lock.yaml`.

## Alternatives Considered

1. **Polyrepo (separate repositories per package):** Harder to coordinate atomic protocol/core/adapter changes and cross-package tests early on.
2. **npm/Yarn workspaces without Turborepo:** Weaker strict dependency isolation than pnpm (risk of phantom dependencies) and no built-in cached task graph.

## Consequences & Trade-Offs

- **Positive:** Atomic refactors, strict dependency isolation, reproducible frozen-lockfile installs, cached build/test/typecheck pipelines.
- **Negative / Risks:** Requires disciplined package boundary enforcement to prevent accidental coupling.

## Verification Plan

Enforced via `pnpm install --frozen-lockfile`, `turbo.json` task graph, ESLint `no-restricted-imports`, and `scripts/check-boundaries.mjs`.
