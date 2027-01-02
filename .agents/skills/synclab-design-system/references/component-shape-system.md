# Component Shape System (Phase 40-R9)

Replaces legacy rectangular `rounded-md` defaults and `6px` badges with SyncLab's softer Expo-inspired shape system while preserving the black & zinc dark theme and functional blue outlines.

## Semantic Radius Tokens (`packages/ui/src/styles/tokens.css`)

| Token | Value | Use |
| :--- | :---: | :--- |
| `--radius-none` | `0px` | Full-bleed bands, edge-to-edge frames |
| `--radius-inline-code` | `6px` | Inline `<code>` and `<Kbd>` keycaps |
| `--radius-compact` | `8px` | Micro indicators, checkboxes |
| `--radius-navigation` | `12px` | Sidebar nav rows (`ex-app-shell-row`), compact toolbar buttons, menu items, tooltips |
| `--radius-icon-button` | `14px` | Soft-square navigation icon buttons (`default`/`lg`) |
| `--radius-menu` | `16px` | Dropdown menus, select popovers, popovers |
| `--radius-panel` | `16px` | Engineering panels, textareas, table outer frame, alerts, network nodes |
| `--radius-code-block` | `16px` | Standalone technical code blocks (`24px` optional for marketing blocks) |
| `--radius-card` | `24px` | Standard cards, marketing cards, `Surface` |
| `--radius-dialog` | `24px` | `Dialog`, `AlertDialog`, `CommandPalette`, bottom sheet top corners |
| `--radius-auth-card` | `24px` | Authentication card |
| `--radius-control` | `9999px` | Single-line `Input`, `SearchInput`, `NumberInput`, `Select` trigger |
| `--radius-button` | `9999px` | Standard `Button` (`primary`, `secondary`, `outline`, `ghost`, `destructive`) |
| `--radius-badge` | `9999px` | All standard `Badge` sizes (`sm`/`compact`, `md`/`default`, `lg`) |
| `--radius-pill` | `9999px` | Avatars, progress tracks, segmented controls/tabs containers, `CopyableValue` inline chips |

## Permanent Rules (`SHAPE-001`–`SHAPE-014`)

- **SHAPE-001:** Standard buttons use fully rounded shapes (`--radius-button`).
- **SHAPE-002:** Standard status badges use fully rounded shapes (`--radius-badge`).
- **SHAPE-003:** Badge size variants (`sm`/`md`/`lg`) control dimensions and typography, independent of radius.
- **SHAPE-004:** Standard single-line inputs and select triggers use fully rounded shapes (`--radius-control`).
- **SHAPE-005:** Navigation icon controls use soft-square `12–14px` radii (`--radius-navigation` / `--radius-icon-button`).
- **SHAPE-006:** Menus and engineering panels use `16px` radii (`--radius-menu` / `--radius-panel`). Table outer frames use `--radius-panel` directly and must not be wrapped inside another bordered `Card`.
- **SHAPE-007:** Standard cards and dialogs use `24px` radii (`--radius-card` / `--radius-dialog`).
- **SHAPE-008:** Avoid `rounded-md` as the default component appearance.
- **SHAPE-009:** Small technical radii require a component-specific reason (inline code, `<Kbd>`, checkboxes).
- **SHAPE-010:** Use centralized semantic radius tokens.
- **SHAPE-011:** Preserve blue interactive outlines (`--interactive-outline`, `--ring`).
- **SHAPE-012:** Maintain identical shape rules across light and dark themes.
- **SHAPE-013:** Never compromise accessibility or functionality for visual styling.
- **SHAPE-014:** All future UI implementation must follow this updated shape system.
