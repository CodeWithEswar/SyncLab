---
name: synclab-audit-phase
description: >-
  Performs a comprehensive SyncLab phase or repository audit across architecture,
  security, database, synchronization, frontend, performance, accessibility, testing,
  and DevOps using synclab-engineering checklists and P0–P4 severity ratings.
---

# SyncLab — Audit Phase Workflow

Follow [`synclab-engineering`](../synclab-engineering/SKILL.md) without modifying code unless remediation is requested.

1. Load `AGENTS.md` and relevant references under `../synclab-engineering/references/`.
2. Execute every applicable checklist in `../synclab-engineering/checklists/` (architecture, security, frontend, database, performance, testing, release).
3. Run applicable non-destructive verification commands and inspect real outputs.
4. Classify confirmed findings from P0 to P4 with file paths, evidence, impact, and remediation.
5. Distinguish executed checks from unexecuted/blocked checks; never fabricate results or claim the system is completely secure.
6. Output the report using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
