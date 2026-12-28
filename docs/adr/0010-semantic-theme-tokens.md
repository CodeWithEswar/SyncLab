# ADR-0010: Semantic Theme Token System (Graphite)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/ui/src/styles/tokens.css`, `ThemeProvider`

## Context

Switching between dark, light, and system themes must avoid expensive JS rerenders of style trees and keep all semantic contrast ratios consistent.

## Decision

Define all Graphite dark (`:root, [data-theme='dark']`) and light (`[data-theme='light']`) values as semantic CSS custom properties bridged to Tailwind CSS v4 via `@theme inline`. Manage mode/persistence through a single `ThemeProvider` and apply initial theme synchronously before React mounts (no inline `<script>`).

## Alternatives Considered

1. **CSS-in-JS runtime theming:** Adds runtime overhead and complicates CSP compliance.
2. **Inline `<script>` in `index.html`:** Requires `script-src 'unsafe-inline'` or per-build CSP hashes.

## Consequences & Trade-Offs

- **Positive:** Instant CSS-variable switching, strict CSP compatibility, zero theme state duplication.
- **Negative / Risks:** A brief theoretical flash is still possible if module script loading is delayed on very slow networks (documented trade-off; hash-based inline bootstrap can be evaluated in deployment phase).

## Verification Plan

Verified in `ThemeProvider` tests and visual CSS token inspection.
