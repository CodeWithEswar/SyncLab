# SyncLab — Code Block Design Reference

Visual and UX standards for `@synclab/ui` code presentation components (`CODE-002`, `CODE-005`–`CODE-008`, `CODE-012`, `CODE-018`).

## Graphite Syntax Palette

| Role | Dark (`#0d0d10` bg) | Light (`#f8f8fa` bg) |
| :--- | :--- | :--- |
| Foreground / Punctuation | `#d4d4d8` | `#18181b` |
| Comments | `#8b949e` | `#5c6470` |
| Keywords | `#c792ea` | `#7c3aed` |
| Strings | `#a5d6a7` | `#166534` |
| Functions | `#82aaff` | `#1d4ed8` |
| Variables / Properties | `#e2c08d` | `#92400e` |
| Numbers / Booleans | `#f78c6c` | `#b45309` |
| Operators | `#89ddff` | `#0369a1` |
| Line Numbers | `#71717a` | `#71717a` |

## Typography & Anatomy

- Font: `Geist Mono Variable` (`var(--font-mono)`), `13px`, line-height `1.65`, tabular line numbers.
- Header: `40px` (`h-10`), language icon, filename/title, optional tabs, restrained toolbar.
- Footer (optional): `28px` (`h-7`), canonical language label, encoding (`UTF-8`), line count.
- Border radius: `var(--radius-lg)` (`10px`) with `1px solid var(--code-border)`.
- Word wrap toggle preserves logical line numbers without duplicating numbers for visual wraps.
- Collapsible long blocks show the exact hidden line count while keeping full original source available for copy.
