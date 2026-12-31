# Accessibility (WCAG 2.2 AA)

- Normal text contrast `>= 4.5:1`; large text and essential UI control borders `>= 3:1`.
- Never convey state by color alone — always pair color with text labels and/or icons.
- Visible `:focus-visible` outlines (`2px` solid `--ring` — `#60a5fa` dark, `#2563eb` light, offset `2px`). Do not suppress native focus without an accessible replacement.
- Full keyboard support: `Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, arrow keys on menus/radiogroups/command palettes, and focus restoration after overlay close.
- Proper ARIA: `role`, `aria-label`, `aria-expanded`, `aria-current="page"`, `aria-live` (`status`/`alert`), `aria-invalid`, `aria-describedby`.
- Zero `axe-core` semantic violations in automated UI tests.
- Respect `prefers-reduced-motion` and `:root[data-motion='reduce']`.
