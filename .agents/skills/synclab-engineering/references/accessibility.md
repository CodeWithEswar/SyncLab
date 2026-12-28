# Accessibility Standards (WCAG 2.2 AA)

Target WCAG 2.2 Level AA across all user-facing views and interactive studios.

- Use semantic HTML landmarks (`header`, `nav`, `main`, `footer`), proper heading hierarchy, and associated `<label>` / accessible names for all controls.
- Maintain sufficient color contrast for text, muted zinc labels, icons, and focus indicators in the Graphite palette.
- Ensure complete keyboard-only operation with logical tab order and visible focus rings (`:focus-visible`).
- Never rely on color alone to convey sync state, conflict status, errors, or chart series — pair with text labels or icons.
- Announce meaningful asynchronous state changes (e.g., offline/online, sync completion, errors) with `aria-live` regions.
- Respect `prefers-reduced-motion` for all Framer Motion and CSS transitions.
- Provide accessible modal/drawer semantics (focus trap, `Escape` dismissal, focus restoration).
- Provide textual summaries or data tables as alternatives for charts and critical network topology controls (do not leave React Flow canvases as the only way to operate features).
- Verify zoom (200%) and responsive layouts across viewports. Combine automated checks with manual review where practical.
