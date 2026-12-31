---
description: Permanent Expo-inspired SyncLab design system governance rules (UI-001 through UI-030) and mandatory dual-skill activation.
trigger: always_on
---

# SyncLab — Design System Governance (`UI-001`–`UI-030`)

SyncLab uses the **Expo-inspired Design System** documented in root [`DESIGN.md`](../../DESIGN.md) as its primary visual authority, replacing legacy Graphite-only visual defaults while preserving SyncLab's original brand identity, SVG logo, `@synclab/ui` (shadcn/ui) architecture, Hugeicons registry, Shiki syntax highlighting, JetBrains Mono for technical/code surfaces, and dark/system theme support.

## Mandatory Dual-Skill Activation

Before implementing, modifying, refactoring, reviewing, or auditing any UI or frontend task:

1. Activate **`synclab-engineering`** ([`.agents/skills/synclab-engineering/SKILL.md`](../skills/synclab-engineering/SKILL.md)).
2. Activate **`synclab-design-system`** ([`.agents/skills/synclab-design-system/SKILL.md`](../skills/synclab-design-system/SKILL.md)).
3. Read root [`DESIGN.md`](../../DESIGN.md) and inspect existing `@synclab/ui` components before creating or modifying UI.
4. Load only the relevant `references/`, `checklists/`, and `templates/` from `synclab-design-system` (progressive disclosure).
5. Verify responsive behavior, keyboard accessibility, reduced motion, theme parity (light/dark/system), and honest test evidence.

## Permanent UI Rules (`UI-001`–`UI-030`)

- **UI-001:** Activate `synclab-design-system` for every UI task.
- **UI-002:** Use the supplied Expo reference (`source-design-system.md` / `DESIGN.md`) as the visual authority.
- **UI-003:** Reuse existing shadcn/ui (`@synclab/ui`) components.
- **UI-004:** Use centralized semantic design tokens (`packages/ui/src/styles/tokens.css`).
- **UI-005:** Use **Inter** for application typography (`700` display/buttons, `400` body) and **JetBrains Mono** / system monospace for technical/code content.
- **UI-006:** Use approved spacing (`4px` grid) and radius scales (`36px` buttons/inputs, `24px` cards/modals, `12px` dropdowns/sidebar rows, `9999px` badges/avatars).
- **UI-007:** Avoid arbitrary hardcoded colors.
- **UI-008:** Preserve light, dark, and system themes using the single existing `ThemeProvider`.
- **UI-009:** Use meaningful Hugeicons with consistent sizes (`14px` inline, `16px` compact, `18–20px` nav, `20px` standard actions, `24px+` feature illustrations).
- **UI-010:** Maintain independent content scrolling (`ApplicationShell`, `min-w-0`, `min-h-0`).
- **UI-011:** Prevent dropdown and dialog layout shifts (`modal={false}` on non-blocking menus).
- **UI-012:** Support mobile, tablet, and desktop (`320px`–`2560px`).
- **UI-013:** Preserve keyboard accessibility, focus visibility, and focus restoration.
- **UI-014:** Respect `prefers-reduced-motion` and `:root[data-motion='reduce']`.
- **UI-015:** Prevent duplicate navigation and form submissions.
- **UI-016:** Reuse existing authentication, routing, and route registries.
- **UI-017:** Never weaken authorization or tenant isolation for UI convenience.
- **UI-018:** Provide appropriate loading, empty, error, and success states.
- **UI-019:** Use actual application data.
- **UI-020:** Never fabricate metrics, stars, customers, or functionality.
- **UI-021:** Preserve existing user data and pending offline operations during recovery.
- **UI-022:** Avoid unnecessary rerenders and heavy dependencies (never install Expo/React Native into `apps/web`).
- **UI-023:** Reuse original SyncLab SVG assets with unique `useId()` identifiers.
- **UI-024:** Keep animations lightweight (`opacity`/`transform`) and purposeful.
- **UI-025:** Avoid unnecessary nested cards and heavy drop shadows.
- **UI-026:** Prevent text overflow and awkward wrapping (`text-balance`, `text-pretty`, `truncate`, `min-w-0`).
- **UI-027:** Use accessible semantic status colors always paired with text labels.
- **UI-028:** Verify shared package exports (`pnpm check:exports`).
- **UI-029:** Perform visual and functional regression tests; report honest results only.
- **UI-030:** Document justified design exceptions (e.g., compact engineering controls, animated auth background, dark-mode adaptation).
- **UI-031:** Keep page headers aligned in a single balanced row (`justify-between items-center`, `flex-nowrap` on narrow mobile with compact/icon-only primary action + `DropdownMenu` overflow menu for secondary actions); never let mobile controls drop awkwardly onto a left-aligned second row with empty right space.

## Dark Theme & Functional Blue Rules (`THEME-001`–`THEME-014`, Phase 40-R8)

- **THEME-001:** Dark theme uses neutral zinc and black surfaces (`#09090b` canvas, `#0c0c0e` sidebar, `#18181b` cards, `#27272a` elevated/borders).
- **THEME-002:** Preserve the Expo-inspired light theme.
- **THEME-003:** Blue (`#3b82f6` outline / `#60a5fa` focus dark, `#2563eb` light) is reserved for functional interaction, selection, and focus indicators.
- **THEME-004:** Ordinary card borders remain neutral.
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

## Component Shape System Rules (`SHAPE-001`–`SHAPE-014`, Phase 40-R9)

- **SHAPE-001:** Standard buttons use fully rounded shapes (`--radius-button` = `9999px`).
- **SHAPE-002:** Standard status badges use fully rounded shapes (`--radius-badge` = `9999px`).
- **SHAPE-003:** Badge size variants (`sm`/`md`/`lg`) control dimensions and typography, independent of radius.
- **SHAPE-004:** Standard single-line inputs and select triggers use fully rounded shapes (`--radius-control` = `9999px`).
- **SHAPE-005:** Navigation icon controls use soft-square `12–14px` radii.
- **SHAPE-006:** Menus and engineering panels use `16px` radii (`--radius-menu` / `--radius-panel`).
- **SHAPE-007:** Standard cards and dialogs use `24px` radii (`--radius-card` / `--radius-dialog`).
- **SHAPE-008:** Avoid `rounded-md` as the default component appearance.
- **SHAPE-009:** Small technical radii require a component-specific reason (inline code, `<Kbd>`, checkboxes).
- **SHAPE-010:** Use centralized semantic radius tokens.
- **SHAPE-011:** Preserve blue interactive outlines.
- **SHAPE-012:** Maintain identical shape rules across light and dark themes.
- **SHAPE-013:** Never compromise accessibility or functionality for visual styling.
- **SHAPE-014:** All future UI implementation must follow this updated shape system.
