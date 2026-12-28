---
name: synclab-review-frontend
description: >-
  Reviews SyncLab frontend UI, Graphite design system consistency, responsiveness,
  state management, interaction quality, and WCAG 2.2 AA accessibility using
  synclab-engineering standards.
---

# SyncLab — Frontend Review Workflow

1. Load [`frontend.md`](../synclab-engineering/references/frontend.md), [`accessibility.md`](../synclab-engineering/references/accessibility.md), and [`frontend-audit.md`](../synclab-engineering/checklists/frontend-audit.md).
2. Inspect components, tokens, state management (Zustand/TanStack Query/local), Strict Mode safety, and error/loading/empty/disabled states.
3. Verify responsive layouts (`min-width: 0`, independent scrolling, no page-level overflow) across mobile, tablet, laptop, and desktop.
4. Check keyboard navigation, focus handling, contrast, non-color state cues, reduced motion, and canvas/chart alternatives.
5. Report confirmed findings (P0–P4) using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
