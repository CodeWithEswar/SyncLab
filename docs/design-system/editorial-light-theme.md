# SyncLab — Editorial Light Theme Token Reference

Coordinated light-mode tokens applied to `[data-theme='light']` in [`packages/ui/src/styles/tokens.css`](../../packages/ui/src/styles/tokens.css) and mirrored in `GRAPHITE_LIGHT_TOKENS` ([`packages/ui/src/foundations/tokens/index.ts`](../../packages/ui/src/foundations/tokens/index.ts)), while preserving SyncLab's dark-mode Graphite theme and radial hero.

## Core Tokens

| Role              | Token                                         | Value                         | Use                                      |
| :---------------- | :-------------------------------------------- | :---------------------------- | :--------------------------------------- |
| Canvas            | `--background`                                | `#ffffff`                     | Pure white page floor                    |
| Canvas Soft       | `--sidebar`                                   | `#fafafa`                     | Alternating bands & sidebar              |
| Surface Strong    | `--surface-elevated`                          | `#f0f0f3`                     | Badges, tiles, elevated surfaces         |
| Hairline          | `--border`                                    | `#f0f0f3`                     | Default 1px divider                      |
| Hairline Strong   | `--border-strong`                             | `#dcdee0`                     | Card & button outlines                   |
| Ink               | `--foreground`                                | `#171717`                     | Display & emphasized text                |
| Body              | `--foreground-muted`                          | `#60646c`                     | Cool gray running copy                   |
| Primary CTA       | `--primary`                                   | `#000000`                     | Pure black CTA fill (white text)         |
| Inline Link       | `--text-link`                                 | `#0d74ce`                     | Inline editorial links only (never CTAs) |
| Hero Wash         | `--gradient-sky-light` / `--gradient-sky-mid` | `#cfe7ff` / `#a8c8e8`         | Light-mode hero backdrop only            |
| Dark Inversion    | `--surface-dark`                              | `#171717`                     | Inverted featured surfaces               |
| Soft Hover Shadow | `--shadow-subtle`                             | `0 4px 12px rgba(0,0,0,0.04)` | Single restrained shadow tier            |

## Landing Rules

- **Hero wash scope:** `.sl-hero-wash` applies only under `[data-theme='light']` inside the hero band — never in dark mode and never outside the hero.
- **CTA geometry:** Light mode uses compact `8px` (`--radius-md`) hero CTAs (`.sl-hero-cta`) while dark mode preserves the Expo-style pill CTAs.
- **Section rhythm:** Major landing bands use `96px` (`py-24`) vertical pacing.
