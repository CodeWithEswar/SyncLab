# ADR-0014: Dev-Only Internal Component Laboratory

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `apps/web/src/dev/DesignSystemLab.tsx`, `apps/web/src/main.tsx`

## Context

Contributors need an interactive surface to inspect all Graphite components, themes, states, and responsive behavior without exposing internal dev tooling in production builds.

## Decision

Serve the interactive Component Laboratory at `/dev/design-system` using a lazy `import('./dev/DesignSystemLab')` gated strictly behind `import.meta.env.DEV`, allowing Vite to statically eliminate the module and its chunk from production builds.

## Alternatives Considered

1. **Always-bundled hidden route:** Bloats production JS and exposes internal dev surfaces.
2. **Separate Storybook app in Phase 02:** Heavy extra dependency footprint before application screens exist.

## Consequences & Trade-Offs

- **Positive:** Zero production bundle cost, zero external tooling drift, guaranteed non-exposure in production.
- **Negative / Risks:** Only accessible when running `pnpm dev` locally.

## Verification Plan

Inspect `apps/web/dist/` after `pnpm -r build` to confirm no `DesignSystemLab` chunk or laboratory text exists in production output.
