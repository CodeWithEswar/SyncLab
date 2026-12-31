# Documentation Shell Governance (Phase 40-R10)

Standalone documentation shell (`apps/web/src/features/docs/DocsLayout.tsx`, `docs.css`) mounted **outside** `ApplicationShell`.

## Layout Dimensions

- Stationary header: `60px` (`--docs-header-height`)
- Stationary left navigation sidebar: `280px` (`--docs-sidebar-width`), collapsible independently via `synclab-docs-sidebar-collapsed`
- Stationary right table of contents: `248px` (`--docs-toc-width`), visible `>= 1280px`, replaced by collapsible **On this page** control below `1280px`
- Article reading width: `max-w-[56rem]`, `overscroll-behavior-y: contain`, `scrollbar-gutter: stable`, `scrollbar-premium`

## Permanent Rules (`DOCUI-001`–`DOCUI-015`)

- **DOCUI-001:** Documentation uses an independent shell outside `ApplicationShell`.
- **DOCUI-002:** Public documentation must not require workspace authentication.
- **DOCUI-003:** Desktop documentation uses stationary left and right panels via CSS Grid.
- **DOCUI-004:** Article content scrolls independently from header, left nav, and TOC.
- **DOCUI-005:** Table of contents derives from document headings with `IntersectionObserver` rooted at the article scroll container.
- **DOCUI-006:** Documentation uses the approved Expo-inspired shape system (Phase 40-R9).
- **DOCUI-007:** Dark mode uses black and zinc (`#09090b`, `#0c0c0e`, `#18181b`, `#27272a`).
- **DOCUI-008:** Blue is used for functional links, active TOC/nav indicators, and focus outlines.
- **DOCUI-009:** Standard badges and controls are fully rounded (`9999px`).
- **DOCUI-010:** Reuse centralized `@synclab/ui` components rather than duplicating primitives.
- **DOCUI-011:** Code examples and references must derive from actual supported workspace APIs.
- **DOCUI-012:** Never execute untrusted runtime MDX or uploaded markup.
- **DOCUI-013:** Preserve mobile responsiveness (`320px+`, auto-closing `Sheet` at `1024px`).
- **DOCUI-014:** Preserve existing documentation URLs (legacy `/w/:ws/p/:p/docs` redirects to `/docs`).
- **DOCUI-015:** Never load private workspace engines, SQLite workers, or Realtime subscriptions in public docs.
