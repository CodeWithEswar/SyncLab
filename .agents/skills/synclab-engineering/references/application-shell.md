# SyncLab — Application Shell & Navigation Governance (`SHELL-001`–`SHELL-015`)

Permanent standards governing the SyncLab application shell, sidebar, toolbar, breadcrumbs, scrolling, and responsiveness.

- **SHELL-001:** Application content (`<main id="main-content">`) owns vertical scrolling; the browser document does not scroll inside the workspace shell (`h-dvh min-h-0 overflow-hidden`).
- **SHELL-002:** Sidebar brand header, sidebar footer, top toolbar, and status bar remain strictly stationary.
- **SHELL-003:** Navigation groups, labels, breadcrumbs, and icons derive from typed route metadata (`apps/web/src/app/registry/routes.ts`).
- **SHELL-004:** Use unique, semantically appropriate Hugeicons through `packages/ui/src/icons/index.tsx`; hide decorative icons from screen readers.
- **SHELL-005:** Reuse `@synclab/ui` primitives rather than duplicating layout or overlay implementations.
- **SHELL-006:** Maintain one centralized global command palette instance (`Ctrl/Cmd+K`) — avoid duplicate search boxes in sidebar/page headers.
- **SHELL-007:** Router state is the sole source of truth for active routes and breadcrumbs; Zustand stores UI preferences only.
- **SHELL-008:** Support accessible mobile Sheet navigation with focus trap, Escape dismissal, and close-on-navigate.
- **SHELL-009:** Prevent unintended horizontal overflow across 320px–1920px (`min-w-0`, `whitespace-normal`, independent table/code scrolling).
- **SHELL-010:** Preserve keyboard navigation (`Ctrl/Cmd+K`, `Ctrl/Cmd+B`, `Escape`, arrow navigation, skip-to-content link, visible focus).
- **SHELL-011:** Never conceal broken card wrapping or clipped content with global `overflow: hidden`.
- **SHELL-012:** Preserve specialized studio layouts (React Flow canvas, resizable inspectors, code/data views).
- **SHELL-013:** Verify both expanded and collapsed sidebar states (with tooltips & accessible labels in rail mode).
- **SHELL-014:** Preserve all existing business, synchronization, and authorization functionality during shell refactors.
- **SHELL-015:** Never fabricate runtime readiness or display obsolete phase labels (`Phase 03`, `Phase 04`, `Not implemented yet`) when features are implemented.
