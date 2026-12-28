---
name: synclab-review-architecture
description: >-
  Reviews SyncLab architecture, package boundaries, dependency directions, ADRs, and
  framework independence using synclab-engineering governance standards.
---

# SyncLab — Architecture Review Workflow

1. Load [`architecture.md`](../synclab-engineering/references/architecture.md) and [`architecture-audit.md`](../synclab-engineering/checklists/architecture-audit.md).
2. Inspect workspace package manifests, `exports`, imports, and dependency graph (check for circular deps, deep imports, and server-to-browser leaks).
3. Verify core/protocol/algorithms remain framework-independent and match existing ADRs under `docs/adr/`.
4. Flag speculative abstractions, duplicate implementations, and missing ADRs.
5. Report confirmed findings (P0–P4) using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
