# ADR-0113: Honest Manual Security Release Readiness Gates

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 36 — Comprehensive Security & Privacy Hardening

## Context

Invented "98% secure" scores mislead reviewers when live PostgreSQL RLS, dynamic scanning, or disclosure channels have not yet been verified.

## Decision

`evaluateSecurityReadiness()` (`packages/core/src/security/readiness.ts`) counts `unknown` and `blocked` gates separately from `pass`, returning `verification_incomplete` by default and prioritizing `failed > blocked > unknown > ready_for_review` (`SEC-028`, `SEC-030`).

## Consequences

- Prevents premature release sign-off while critical live checks remain pending.
