# Interactive Outline System (Phase 40-R8)

Blue is a **functional interaction signal**, never a decorative wash on static cards or dividers.

## Tokens

| Token | Dark | Light | Use |
| :--- | :--- | :--- | :--- |
| `--ring` / `--focus-ring` / `--sidebar-ring` | `#60a5fa` (blue-400) | `#2563eb` (blue-600) | Keyboard `:focus-visible` outline (`2px`, offset `2px`) |
| `--interactive-outline` | `#3b82f6` (blue-500) | `#2563eb` (blue-600) | Outline buttons, checked checkboxes/radios, active sidebar indicator, focused inputs |
| `--interactive-foreground` | `#93c5fd` (blue-300) | `#1d4ed8` (blue-700) | Text/icon on blue outline buttons and selected info controls |
| `--selected-background` | `#172554` (blue-950) | `#eff6ff` (blue-50) | Subtle tint behind selected interactive items |

## Interactive State Hierarchy

- **Default:** Neutral zinc border (`--border` / `--control-border`).
- **Hover:** Slightly brighter zinc border or `--surface-hover`.
- **Selected:** Blue border (`--interactive-outline`) with optional subtle `--selected-background` tint.
- **Keyboard Focused:** Visible `2px` `--ring` outline (`:focus-visible`), never causing layout shift.
- **Disabled:** Muted neutral appearance with `disabled:opacity-50`.
- **Invalid:** Semantic red border (`--danger-foreground`) with accessible validation message (`role="alert"`).
