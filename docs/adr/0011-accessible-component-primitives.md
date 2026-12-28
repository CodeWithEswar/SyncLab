# ADR-0011: Accessible Component Primitives (Radix UI + shadcn Pattern)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/ui`

## Context

Dialogs, menus, tabs, selects, sliders, and tooltips require reliable keyboard navigation, ARIA roles, focus trapping, and focus restoration.

## Decision

Compose `@synclab/ui` interactive controls on top of headless **Radix UI** primitives styled with Graphite tokens using `class-variance-authority` and `tailwind-merge` (the shadcn/ui architecture pattern).

## Alternatives Considered

1. **Hand-rolled modal/menu focus management:** High risk of subtle keyboard and screen-reader bugs.
2. **Heavy pre-styled UI kit:** Harder to match Graphite visual restraint and conflicts with Tailwind v4 tokens.

## Consequences & Trade-Offs

- **Positive:** Proven WCAG-oriented behavior, full visual ownership, minimal styling conflicts.
- **Negative / Risks:** Multiple `@radix-ui/*` packages require periodic dependency audits.

## Verification Plan

Verified via Vitest + Testing Library keyboard/focus tests and `axe-core` assertions in `packages/ui/tests/components.test.tsx`.
