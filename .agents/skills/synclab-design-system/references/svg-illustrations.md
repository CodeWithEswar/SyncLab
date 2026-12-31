# SVG Illustrations

- Reuse original SyncLab SVG assets (`packages/ui/src/illustrations/`, `apps/web/src/features/landing/illustrations/`).
- Use unique IDs via React `useId()` for `<defs>`, `<radialGradient>`, `<linearGradient>`, and clip paths.
- Use theme-aware semantic CSS variables (`var(--foreground)`, `var(--surface-elevated)`, `var(--border-strong)`) rather than hardcoded light-only or dark-only fills.
- Optimize paths, preserve responsive `viewBox`, and honor reduced-motion with static fallbacks.
- Reserve illustrations for landing demos, auth background, and meaningful system states — not every dashboard card.
