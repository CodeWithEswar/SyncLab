# Design Tokens

Authoritative source: [`DESIGN.md`](../../../../DESIGN.md) and [`source-design-system.md`](./source-design-system.md).
Runtime stylesheet: `packages/ui/src/styles/tokens.css`.
Typed reference: `packages/ui/src/foundations/tokens/index.ts`.

## Core Semantic Mapping

| Purpose | CSS Custom Property | Light | Dark (Zinc & Black) |
| :--- | :--- | :--- | :--- |
| Canvas | `--background`, `--surface-base` | `#ffffff` | `#09090b` |
| Soft canvas / sidebar | `--sidebar`, `--canvas-soft` | `#f8f9fa` | `#0c0c0e` |
| Card surface | `--surface`, `--card`, `--surface-raised` | `#ffffff` | `#18181b` |
| Elevated surface | `--surface-elevated`, `--secondary` | `#f8f9fa` | `#27272a` |
| Hover surface | `--surface-hover` | `#f1f3f5` | `#202023` |
| Primary ink / CTA | `--primary`, `--foreground` | `#1c2024` | `#fafafa` |
| Primary foreground | `--primary-foreground` | `#ffffff` | `#09090b` |
| Body copy | `--foreground-muted` | `#60646c` | `#a1a1aa` |
| Subtle / placeholder | `--text-subtle` | `#60646c` (`#8b8d98` mute) | `#71717a` (`#94949e` AA text) |
| Hairline border | `--border` | `#e5e7eb` | `#27272a` |
| Strong border / input | `--border-strong`, `--input` | `#d1d5db` | `#3f3f46` |
| Interactive outline | `--interactive-outline` | `#2563eb` | `#3b82f6` |
| Focus ring | `--ring`, `--focus-ring` | `#2563eb` | `#60a5fa` |
| Selected surface | `--selected-background` | `#eff6ff` | `#172554` |
| Card shadow | `--shadow-card` | `0px 3px 6px rgb(0 0 0 / 0.08), 0px 2px 4px rgb(0 0 0 / 0.07)` | `0px 3px 6px rgb(0 0 0 / 0.36), 0px 2px 4px rgb(0 0 0 / 0.28)` |

## Radii

- `--radius-xs`: `4px` (micro tags, status dots)
- `--radius-sm`: `8px` (compact chips, secondary labels)
- `--radius-md`: `8px` (legacy compact control alias)
- `--radius-lg`: `12px` (dropdown menus, sidebar nav rows `ex-app-shell-row`)
- `--radius-xl`: `16px` (nested summary boxes, drawer edges)
- `--radius-xxl`: `24px` / `--radius-card` (cards, modals, auth card, toasts, code blocks)
- `--radius-button`: `36px` (primary/secondary buttons, CTAs, form inputs)
- `--radius-pill`: `9999px` (circular avatars, status badges, announcement chips)

## Governance

- Never create competing theme files or override tokens with hardcoded hex values inside feature components.
- For normal body text on light canvas, keep contrast `>= 4.5:1` (`--foreground-subtle: #62666e`). Restrict `--text-mute` (`#8b8d98`) to placeholders, disabled states, and decorative captions.
