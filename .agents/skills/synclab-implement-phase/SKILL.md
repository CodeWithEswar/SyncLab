---
name: synclab-implement-phase
description: >-
  Executes a full SyncLab implementation phase using the synclab-engineering governance
  workflow (Discovery, Planning, Implementation, Verification, Audit, Phase Report).
  Use when asked to implement any numbered SyncLab phase.
---

# SyncLab — Implement Phase Workflow

Follow [`synclab-engineering`](../synclab-engineering/SKILL.md) Stages A–F strictly.

1. **Discovery (Stage A):** Read `AGENTS.md`, previous `docs/phases/` reports, repo status, and [`pre-implementation.md`](../synclab-engineering/checklists/pre-implementation.md). Load only relevant docs from `../synclab-engineering/references/`.
2. **Planning (Stage B):** Draft scope, explicit non-goals, affected package boundaries, failure modes, and acceptance criteria using [`implementation-plan.md`](../synclab-engineering/templates/implementation-plan.md). Author ADRs using [`architecture-decision.md`](../synclab-engineering/templates/architecture-decision.md) for significant decisions.
3. **Implementation (Stage C):** Follow [`implementation.md`](../synclab-engineering/checklists/implementation.md). Keep changes scoped to the phase; add tests and update docs alongside code.
4. **Verification (Stage D):** Run all applicable install, format, lint, typecheck, test, build, migration, security, and accessibility checks. Record exact outputs.
5. **Audit (Stage E):** Execute all relevant domain checklists under `../synclab-engineering/checklists/`. Fix confirmed P0/P1 defects within scope.
6. **Report (Stage F):** Write `docs/phases/phase-XX-*.md` using [`phase-report.md`](../synclab-engineering/templates/phase-report.md). Do not automatically start the next phase.
