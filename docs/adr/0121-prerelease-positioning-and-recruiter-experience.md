# ADR 0121: Prerelease Positioning (`0.1.0-alpha.1`) & Isolated Recruiter Experience

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 40 (Portfolio Launch & Recruiter Experience)

## Context

Reaching Phase 40 completes the original implementation roadmap locally, but live deployment, npm publication, remote CI, Playwright browser E2E, and live PG 16–25 migration pushes remain blocked externally.

## Decision

Position SyncLab honestly as **`0.1.0-alpha.1` prerelease** (not `v1.0.0`), expose a login-free local educational 7-step `/recruiter` experience backed by `@synclab/core` (`RECRUITER_DEMO_STEPS`), and keep all portfolio/resume/interview materials strictly grounded in verified repository evidence.

## Consequences

- Zero fabricated metrics, fake deployment claims, or misleading `v1.0` readiness statements.
- Recruiters can evaluate architecture, distributed systems trade-offs, and interactive walkthroughs within 60 seconds without requiring cloud credentials.
