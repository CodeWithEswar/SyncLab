---
name: synclab-fix-bug
description: >-
  Investigates, reproduces, fixes, and regression-tests a SyncLab bug following
  synclab-engineering rules. Use when diagnosing errors, failing tests, regressions,
  or unexpected behavior in SyncLab.
---

# SyncLab — Fix Bug Workflow

Follow [`synclab-engineering`](../synclab-engineering/SKILL.md) and [`code-quality.md`](../synclab-engineering/references/code-quality.md).

1. **Reproduce:** Confirm exact reproduction steps, environment, and failing test/output.
2. **Root Cause:** Inspect affected modules, boundaries, and recent changes; identify the underlying defect rather than masking symptoms.
3. **Minimal Correct Fix:** Implement the smallest cohesive fix inside the right architectural layer. Do not silence errors, add unsafe casts, or weaken assertions.
4. **Regression Test:** Add a deterministic test covering the bug and related edge cases (per [`testing.md`](../synclab-engineering/references/testing.md)).
5. **Verify & Audit:** Run affected checks, builds, and targeted security/integrity/performance checks for regressions.
6. **Report:** Summarize root cause, fix, files changed, actual test results, and any remaining risk.
