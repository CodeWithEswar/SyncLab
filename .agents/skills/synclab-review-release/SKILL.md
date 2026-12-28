---
name: synclab-review-release
description: >-
  Evaluates SyncLab release readiness across quality gates, CI/CD, security,
  migrations, health checks, observability, documentation, and approval requirements
  using synclab-engineering standards.
---

# SyncLab — Release Review Workflow

1. Load [`devops.md`](../synclab-engineering/references/devops.md) and [`release-readiness.md`](../synclab-engineering/checklists/release-readiness.md).
2. Verify all mandatory quality gates, reproducible installs, CI workflow results (distinguishing local vs remote CI), security audit, migration/rollback readiness, and docs.
3. Confirm explicit human approval is obtained before any deploy, package publish, or production mutation.
4. Output verdict (`PASS` / `FAIL` / `BLOCKED`) and open items using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
