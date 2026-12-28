# Spacing, Control Heights & Layout Tokens

Spacing follows practical 4px increments via Tailwind utilities.

## Control Heights

| Token               | Value  | Use                                 |
| :------------------ | :----- | :---------------------------------- |
| `--control-compact` | `28px` | Dense toolbars & pagination         |
| `--control-sm`      | `32px` | Inline actions & compact forms      |
| `--control-default` | `36px` | Standard buttons & inputs           |
| `--control-lg`      | `44px` | Prominent / touch-friendly controls |

## Radii & Z-Index

- Radii: `--radius-xs` (4px), `--radius-sm` (6px), `--radius-md` (8px), `--radius-lg` (10px), `--radius-xl` (12px).
- Z-index layers: `base (0)`, `sticky (20)`, `header (30)`, `drawer (40)`, `popover (50)`, `modal (60)`, `toast (70)`, `tooltip (80)`.
- Breakpoints (`BREAKPOINTS`): `320`, `640`, `768`, `1024`, `1280`, `1440`, `1920`.
