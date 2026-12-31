# Dark Theme Governance (Phase 40-R8)

SyncLab's dark theme uses **neutral black and zinc surfaces** (replacing previous blue-gray tones), reserving **blue strictly for functional interaction, selection, and focus indicators**.

## Official Surface Hierarchy

| Role | Token | Value |
| :--- | :--- | :--- |
| App background | `--background`, `--surface-base` | `#09090b` (zinc-950) |
| Sidebar / top nav | `--sidebar` | `#0c0c0e` (near-black) |
| Card / popover surface | `--card`, `--popover`, `--surface-raised` | `#18181b` (zinc-900) |
| Elevated surface | `--surface-elevated`, `--secondary`, `--accent` | `#27272a` (zinc-800) |
| Hover surface | `--surface-hover` | `#202023` |
| Default border | `--border`, `--sidebar-border` | `#27272a` (zinc-800) |
| Strong border / input | `--border-strong`, `--input`, `--control-border` | `#3f3f46` (zinc-700) |
| Primary text / CTA fill | `--foreground`, `--primary`, `--text-primary` | `#fafafa` |
| Secondary text | `--foreground-muted`, `--text-secondary` | `#a1a1aa` |
| Subtle text (normal copy) | `--foreground-subtle` | `#94949e` (WCAG AA compliant) |
| Subtle/mute placeholder | `--text-subtle`, `--text-mute` | `#71717a` (decorative/disabled/placeholders) |
| Scrollbar thumb / hover | `--scrollbar-thumb` / `--scrollbar-thumb-hover` | `#3f3f46` / `#52525b` |

## Rules (`THEME-001`–`THEME-014`)

- **THEME-001:** Dark theme uses neutral zinc and black surfaces.
- **THEME-002:** Preserve the Expo-inspired light theme (`#ffffff`, `#f8f9fa`, `#1c2024`, `#e5e7eb`, `#eef2f7`).
- **THEME-003:** Blue is reserved for functional interaction, selection, and focus indicators.
- **THEME-004:** Ordinary card borders remain neutral (`#27272a` dark, `#e5e7eb` light).
- **THEME-005:** Standard engineering badges use the medium compact variant (`6px` radius, `22px` min-height).
- **THEME-006:** Semantic status colors represent actual states only.
- **THEME-007:** Use centralized reusable component variants.
- **THEME-008:** Do not introduce hardcoded page-specific theme colors.
- **THEME-009:** Preserve independent content scrolling.
- **THEME-010:** Prevent overlay-induced layout shifts.
- **THEME-011:** Preserve original SVG assets and existing animation infrastructure.
- **THEME-012:** Verify WCAG 2.2 AA contrast in both themes.
- **THEME-013:** Preserve all authentication, routing, and synchronization functionality.
- **THEME-014:** Every future implementation prompt must follow the updated design system.
