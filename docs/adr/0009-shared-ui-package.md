# ADR-0009: Shared UI Package Architecture (`@synclab/ui`)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/ui`, `apps/web`, future frontend apps

## Context

SyncLab will grow across dozens of screens, studios, and inspectors. Duplicating visual styles or component primitives per app causes theme drift, accessibility regressions, and inconsistent interactions.

## Decision

Centralize design tokens, brand assets, motion presets, icons, providers, and UI components inside `packages/ui` (`@synclab/ui`), declaring `react` and `react-dom` as peer dependencies to prevent duplicate React instances.

## Alternatives Considered

1. **Local components inside `apps/web`:** Cannot be cleanly reused by future docs or auxiliary frontends.
2. **Adopting an opinionated third-party component suite:** Harder to enforce the restrained Graphite identity and increases bundle weight.

## Consequences & Trade-Offs

- **Positive:** Single authoritative UI system, explicit exports, tree-shakeable icons, boundary-checked against server imports.
- **Negative / Risks:** Requires building `packages/ui` before consumers during CI/builds (handled by Turborepo `^build`).

## Verification Plan

Enforced via `scripts/check-boundaries.mjs`, ESLint `no-restricted-imports`, `packages/ui` build/tests, and Tailwind `@source` scanning in `apps/web`.
