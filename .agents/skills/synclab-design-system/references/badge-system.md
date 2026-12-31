# Badge System (Phase 40-R9)

Shared component: `packages/ui/src/components/primitives/Badge.tsx`.

## Size Variants (independent of border radius — all standard sizes are `rounded-full` via `--radius-badge`)

| Size | Font | Padding | Min Height | Radius | Use |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `sm` / `compact` | `11px` | `2px 8px` | `20px` | `9999px` | Ultra-dense tables, inline metadata |
| `md` / `default` *(default)* | `12px` | `4px 12px` | `24px` | `9999px` | Standard engineering status badges |
| `lg` | `13px` | `4px 14px` | `28px` | `9999px` | Prominent headers / detail panels |

All sizes inherit `rounded-[var(--radius-badge)]` (`9999px`) per `SHAPE-002` and `SHAPE-003`.

## Semantic Variants (Dark Mode)

| Tone | Background | Text | Border |
| :--- | :--- | :--- | :--- |
| `default` / `neutral` / `local` | `#18181b` | `#d4d4d8` | `#3f3f46` |
| `success` | `#052e16` | `#4ade80` | `#166534` |
| `warning` / `deprecated` | `#29200e` | `#fbbf24` | `#854d0e` |
| `danger` / `error` | `#2a1215` | `#f87171` | `#7f1d1d` |
| `info` / `running` / `protected` / `cloud` | `#172554` | `#93c5fd` | `#1e40af` |
| `conflict` / `experimental` | `#29180b` | `#fdba74` | `#9a3412` |
| `offline` | `#18181b` | `#a1a1aa` | `#3f3f46` |
| `outline` | `transparent` | `#93c5fd` | `#3b82f6` |

## Usage Rules

- Always pair status colors with concise text labels (and optional `11–13px` icon or dot).
- Bind runtime badges strictly to real application state — never fabricate `Connected`, `Synced`, or `Healthy`.
- Avoid decorative badges on every heading.
