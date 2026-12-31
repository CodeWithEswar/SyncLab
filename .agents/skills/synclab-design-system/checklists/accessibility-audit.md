# Accessibility Audit Checklist

- [ ] Normal text contrast `>= 4.5:1`; large text & essential control borders `>= 3:1`.
- [ ] Color is never the sole indicator of status (text label/icon paired).
- [ ] Visible `:focus-visible` indicator on every interactive element.
- [ ] Full keyboard operation (`Tab`, `Enter`, `Space`, `Escape`, arrow keys) and focus return.
- [ ] Accessible names on all icon-only buttons, inputs, dialogs, and menus.
- [ ] Proper semantic heading hierarchy and live-region announcements (`status` / `alert`).
- [ ] `prefers-reduced-motion` and `:root[data-motion='reduce']` respected.
- [ ] `axe-core` reports zero semantic violations on tested routes/components.
