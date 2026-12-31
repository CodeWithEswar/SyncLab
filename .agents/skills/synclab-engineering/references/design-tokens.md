# SyncLab — Design Tokens Reference

All visual tokens are centralized in [`packages/ui/src/styles/tokens.css`](../../../../packages/ui/src/styles/tokens.css) and mirrored in [`packages/ui/src/foundations/tokens/index.ts`](../../../../packages/ui/src/foundations/tokens/index.ts).

- **Light theme (authoritative default per `DESIGN.md`):** Pure white `#ffffff` canvas, `#fafafa` soft band/sidebar, `#f0f0f3` hairline/surface-strong, `#dcdee0` strong border, `#171717` ink, `#60646c` body, `#000000` primary CTA, `#0d74ce` inline text link only, hero-only `#cfe7ff` / `#a8c8e8` atmospheric wash.
- **Dark theme extension:** Derived cleanly using identical CSS custom property names (`#09090b` canvas, `#111113` sidebar, `#18181b` surface, `#27272a` elevated/border, `#3f3f46` strong border, `#fafafa` ink/primary, `#a1a1aa` muted). Single `ThemeProvider` — never introduce a duplicate theme context.
- **Fonts:** `--font-sans` (`Inter Variable`), `--font-mono` (`JetBrains Mono Variable`).
- **Radii:** `--radius-xs: 4px`, `--radius-sm: 6px`, `--radius-md: 8px` (buttons/inputs), `--radius-lg: 12px` (cards/code), `--radius-xl: 16px` (device mockups), `--radius-xxl: 24px`, `--radius-pill: 9999px` (badges/avatars).
