# UI Implementation Checklist

- [ ] Both `synclab-engineering` and `synclab-design-system` skills activated.
- [ ] Root `DESIGN.md` read and relevant `references/` consulted.
- [ ] Existing `@synclab/ui` components inspected and reused (zero duplicates).
- [ ] Semantic tokens used (`tokens.css`); zero arbitrary hardcoded colors.
- [ ] Typography follows Inter (`700` display/buttons, `400` body) and JetBrains Mono / monospace for code.
- [ ] Radii match spec (`36px` buttons/inputs, `24px` cards/modals, `12px` dropdowns/sidebar rows, `9999px` badges/avatars).
- [ ] Light, dark, and system themes verified.
- [ ] Semantic Hugeicons with consistent sizes (`14`/`16`/`18-20`/`24+`).
- [ ] Loading, empty, error, and success states implemented honestly.
- [ ] Independent scrolling and non-shifting overlays verified.
- [ ] Responsive behavior (`320px`–`2560px`) checked with zero horizontal overflow.
- [ ] Keyboard navigation, focus rings, ARIA attributes, and reduced motion verified.
- [ ] Targeted tests, build, lint, format, and typecheck executed honestly.
