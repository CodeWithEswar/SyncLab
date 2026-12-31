# System State Design (`STATE-001`–`STATE-020`)

Authoritative engineering governance for SyncLab system states across `@synclab/ui` and `apps/web`.

## Permanent Rules

- **STATE-001:** Every asynchronous feature requires appropriate loading, empty, success, and error handling.
- **STATE-002:** Distinguish operational failures from rendering failures.
- **STATE-003:** Preserve the application shell during ordinary navigation.
- **STATE-004:** Never introduce artificial loading delays.
- **STATE-005:** Use cached authorized content during background revalidation.
- **STATE-006:** Reuse existing original SVG illustrations (`SystemStateIllustration`).
- **STATE-007:** Preserve reduced-motion support (`prefers-reduced-motion` and `[data-motion="reduce"]`).
- **STATE-008:** Never expose sensitive production diagnostics (stack traces, filesystem paths, tokens).
- **STATE-009:** Recovery actions must perform actual recovery.
- **STATE-010:** Do not discard pending operations during recovery.
- **STATE-011:** Restore the requested route after refresh.
- **STATE-012:** Prevent duplicate loading providers.
- **STATE-013:** Avoid unnecessary fullscreen loaders.
- **STATE-014:** Root emergency fallbacks require minimal independent dependencies.
- **STATE-015:** Fix underlying module errors instead of merely hiding them.
- **STATE-016:** Never fabricate progress percentages.
- **STATE-017:** Offline states must preserve supported local functionality.
- **STATE-018:** Every state must support mobile layouts (`320px–2560px`).
- **STATE-019:** Reuse existing theme and scrollbar systems.
- **STATE-020:** Every recovery flow requires regression verification.

## Visual Direction

- Neutral Graphite surfaces (`--background`, `--sidebar`, `--surface-elevated`). Never fill full error pages with red backgrounds.
- Responsive isometric SVG illustrations (`160–240px` desktop, `120–180px` mobile, compact `sm` for cards/tables).
- Maximum text width ~`440px`, headings `20–26px`, descriptions `14–15px`.
- Collapsible sanitized diagnostics powered by `JsonViewer`.
