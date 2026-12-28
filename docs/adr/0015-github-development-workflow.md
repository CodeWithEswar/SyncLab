# ADR-0015: Permanent GitHub Development Workflow

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** Repository governance, `.agents/skills/synclab-engineering/`

## Context

SyncLab is now hosted on GitHub (`origin`), requiring consistent branching, Conventional Commits, diff/secret reviews, and explicit authorization before remote writes across all remaining phases.

## Decision

Integrate `references/github-workflow.md` and `checklists/github-audit.md` directly into the `synclab-engineering` skill. Use lightweight feature branches (`feat/phase-XX-<slug>`), Conventional Commits, and require explicit authorization before pushing, releasing, or altering remote settings.

## Alternatives Considered

1. **Ad-hoc commits directly to `main`:** Poor auditability and higher risk of unreviewed broken states.
2. **Heavy GitFlow (develop/release/hotfix):** Unnecessary complexity for SyncLab's current stage.

## Consequences & Trade-Offs

- **Positive:** Clean recruiter-readable history, clear diff review gates, protected `main` branch.
- **Negative / Risks:** Slight discipline overhead per phase.

## Verification Plan

Enforced via `checklists/github-audit.md` during every phase completion report.
