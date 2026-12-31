# SyncLab — Design System Compliance Audit Checklist (`DESIGN-001`–`020`)

- [ ] Root [`DESIGN.md`](../../../../DESIGN.md) consulted prior to editing UI code.
- [ ] All colors, borders, typography, and radii consume semantic CSS custom properties (`tokens.css`).
- [ ] Interface uses **Inter Variable** (`--font-sans`) and technical/code surfaces use **JetBrains Mono Variable** (`--font-mono`).
- [ ] Light theme matches `#ffffff` canvas, `#fafafa` soft band, `#f0f0f3` / `#dcdee0` hairlines, `#171717` ink, `#60646c` body, `#000000` primary CTA, `#0d74ce` inline links only, and hero-only sky-blue wash.
- [ ] Dark theme preserves accessible contrast and compatible semantic token parity via the single `ThemeProvider`.
- [ ] Controls use `8px` (`--radius-md`), cards/code use `12px` (`--radius-lg`), badges/avatars use `--radius-pill`.
- [ ] Components reuse `@synclab/ui`, centralized Hugeicons, and Shiki (`CODE-001`–`020`).
- [ ] Responsive from `320px` to `2560px` with zero horizontal overflow and zero overlay layout shifts.
- [ ] WCAG 2.2 AA contrast, focus indicators, keyboard navigation, and `reduced-motion` verified.
- [ ] Build, typecheck, lint, `check:gates`, `format:check`, and automated tests pass.
