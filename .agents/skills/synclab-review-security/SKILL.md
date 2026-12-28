---
name: synclab-review-security
description: >-
  Reviews SyncLab security controls, trust boundaries, auth/authorization, RLS,
  input validation, secrets handling, headers, CORS, dependencies, and threat model
  using synclab-engineering security standards.
---

# SyncLab — Security Review Workflow

1. Load [`security.md`](../synclab-engineering/references/security.md), [`security-audit.md`](../synclab-engineering/checklists/security-audit.md), and `docs/security/threat-model.md`.
2. Audit auth/authz boundaries (BOLA/IDOR, BFLA, workspace isolation), secrets exposure, `.gitignore`, env templates, input/output handling, CORS/CSP/headers, limits, and bundle separation.
3. Run repository secret checks and dependency vulnerability audit (`pnpm audit` when lockfile exists).
4. Record confirmed findings (P0–P4) with concrete evidence and remediations using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
5. State deferred controls explicitly; never claim complete security from automated scans alone.
