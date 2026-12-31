# SyncLab — Design System Governance (`DESIGN-001`–`DESIGN-020`)

The authoritative visual specification lives at the repository root in [`DESIGN.md`](../../../../DESIGN.md). **Do not duplicate `DESIGN.md` here.** Always read `DESIGN.md` directly before writing or modifying any UI code.

## Mandatory Workflow for Every UI Task

1. Activate `synclab-engineering`.
2. Read [`DESIGN.md`](../../../../DESIGN.md).
3. Inspect existing `@synclab/ui` components and semantic tokens (`tokens.css`).
4. Reuse shadcn/ui primitives, Hugeicons, Shiki (`CODE-001`–`020`), and Inter + JetBrains Mono.
5. Implement with centralized tokens — zero hardcoded repeated hex colors in components.
6. Audit compliance against [`design-system-audit.md`](../checklists/design-system-audit.md).
7. Verify responsiveness (`320px–2560px`), WCAG 2.2 AA accessibility, builds, and regression tests.

## Precedence

When earlier Graphite/Geist visual defaults conflict with `DESIGN.md`, **`DESIGN.md` wins**. Existing architecture, security, RLS, auth, synchronization, routing, and accessibility guarantees remain mandatory.
