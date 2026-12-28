---
name: synclab-review-authorization
description: >-
  Reviews SyncLab RBAC permission contracts, deny-by-default API authorization,
  resource ownership checks, guest isolation, and mass-assignment defenses using
  synclab-engineering IAM standards.
---

# SyncLab — Authorization Review Workflow

1. Load [`authorization.md`](../synclab-engineering/references/authorization.md) and [`authorization-audit.md`](../synclab-engineering/checklists/authorization-audit.md).
2. Audit `@synclab/permissions`, API authorization middleware/service, route schemas, and guest access boundaries.
3. Verify negative tests cover 401/403/BOLA/BFLA/privilege-escalation scenarios.
4. Classify findings P0–P4 using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
