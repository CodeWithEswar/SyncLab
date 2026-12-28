# Accessibility (WCAG 2.2 AA Target)

- Semantic landmarks (`header`, `nav`, `main`, `footer`), heading hierarchy, and explicit `<label htmlFor>` / `aria-describedby` / `aria-invalid` associations.
- Visible 2px `:focus-visible` outlines using `--focus-ring`.
- Radix UI overlays handle focus trapping, `Escape` dismissal, and focus restoration to triggers.
- Every synchronization `StatusIndicator` pairs an icon/dot with visible text (never color alone).
- Decorative Hugeicons glyphs set `aria-hidden="true"`; `IconButton` enforces a required `aria-label`.
- Toasts announce via `role="status"` (`polite`) or `role="alert"` (`assertive`).
- Note: Automated `axe-core` tests run in jsdom (`color-contrast` rule disabled there because jsdom lacks layout/paint style computation). Manual browser contrast, zoom (200%), and keyboard checks remain necessary before public release.
