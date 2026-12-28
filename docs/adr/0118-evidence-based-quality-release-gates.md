# ADR 0118: Evidence-Based Quality Release Gates

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 38 (Quality & Reliability Engineering)

## Context

Single numeric "quality scores" obscure missing external evidence (live PostgreSQL RLS push, Playwright browser E2E, remote GitHub Actions CI) and risk approving unverified releases.

## Decision

Implement `QUALITY_RELEASE_GATES` and `evaluateQualityReadiness()` in `@synclab/core` where `unknown`, `blocked`, and `fail` strictly prevent `release_ready_for_review`. Expose the matrix read-only/manual-toggle in `/quality` with no arbitrary browser test runner or fabricated score.

## Consequences

- Honest `incomplete` / `blocked` status until every required external check is executed against the exact candidate commit.
