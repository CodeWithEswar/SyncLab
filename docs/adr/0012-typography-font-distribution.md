# ADR-0012: Self-Hosted Variable Typography (Geist Sans & Geist Mono)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/ui/src/styles/index.css`, `apps/web`

## Context

SyncLab requires Geist Sans and Geist Mono without relying on external CDNs that harm offline reliability, privacy, and strict Content Security Policy.

## Decision

Bundle **Geist Sans** and **Geist Mono** via `@fontsource-variable/geist` and `@fontsource-variable/geist-mono` (MIT/OFL-compatible self-hosted WOFF2 variable fonts).

## Alternatives Considered

1. **Google Fonts / external CDN `<link>`:** Requires third-party network requests and weakens offline-first posture and CSP.

## Consequences & Trade-Offs

- **Positive:** Works offline, strict `font-src 'self'`, variable font weights without multiple files.
- **Negative / Risks:** Adds self-hosted WOFF2 assets to production `dist/assets/`.

## Verification Plan

Measured in Vite production build output report in `docs/phases/phase-02-design-system.md`.
