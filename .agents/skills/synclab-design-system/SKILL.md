---
name: synclab-design-system
description: >-
  Permanent Expo-inspired visual design system, reusable component governance,
  responsive rules, accessibility, motion, iconography, and UI audit workflows
  for SyncLab. Activate alongside synclab-engineering before any UI, frontend,
  component, styling, landing page, auth, or design-system task in SyncLab.
---

# SyncLab Design System Skill

Use this skill alongside [`synclab-engineering`](../synclab-engineering/SKILL.md) and root [`DESIGN.md`](../../../DESIGN.md) for every UI implementation, redesign, bug fix, responsive improvement, or visual audit in SyncLab.

**Authority:** The supplied Expo Design System ([`references/source-design-system.md`](./references/source-design-system.md)) is the primary visual reference, adapted strictly to SyncLab's own brand identity, logo, `@synclab/ui` (shadcn/ui) components, Hugeicons registry, Shiki syntax highlighting, and light/dark/system themes. **Never copy Expo branding or install Expo/React Native into `apps/web`.**

## Mandatory Activation Workflow

1. Confirm engineering rules via [`synclab-engineering`](../synclab-engineering/SKILL.md) and permanent UI rules (`UI-001`–`UI-030`) in [`.agents/rules/synclab-design-governance.md`](../../rules/synclab-design-governance.md).
2. Read root [`DESIGN.md`](../../../DESIGN.md) and inspect existing `@synclab/ui` primitives before authoring new components or styles.
3. Load only the references, checklists, and templates relevant to the active task (progressive disclosure).
4. Reuse centralized tokens (`packages/ui/src/styles/tokens.css`), `ThemeProvider`, Hugeicons registry, and shadcn/ui components.
5. Verify responsive viewports (`320px`–`2560px`), keyboard navigation, WCAG 2.2 AA contrast, reduced motion, and both light/dark themes.
6. Run applicable verification gates and record honest `PASS` / `FAIL` / `BLOCKED` / `NOT APPLICABLE` outcomes.

## Quick Token Summary

| Token | Value (Light) | Value (Dark — Zinc & Black) | Use |
| :--- | :--- | :--- | :--- |
| Canvas / Background | `#ffffff` | `#09090b` | Default page background |
| Soft Canvas / Sidebar | `#f8f9fa` | `#0c0c0e` | Inset panels, sidebar, top nav |
| Card / Popover | `#ffffff` | `#18181b` | Cards, menus, dialogs |
| Elevated Surface | `#f8f9fa` | `#27272a` | Secondary fills, hover tiles |
| Primary / Ink | `#1c2024` | `#fafafa` | Headings, primary CTA fill |
| Body Copy | `#60646c` | `#a1a1aa` | Supporting copy (WCAG AA compliant) |
| Mute / Placeholder | `#8b8d98` | `#71717a` | Placeholders, disabled, decorative |
| Hairline Border | `#e5e7eb` | `#27272a` | Dividers, neutral borders (`#3f3f46` strong) |
| Blue Focus / Outline | `#2563eb` | `#60a5fa` / `#3b82f6` | Functional interaction & `:focus-visible` only |
| Selected Surface | `#eff6ff` | `#172554` | Active/selected interactive tint |
| Button / Input / Select Radius | `9999px` | `9999px` | Standard buttons, single-line inputs, select triggers |
| Card / Modal Radius | `24px` | `24px` | Cards, dialogs, auth card, toasts |
| Menu / Panel / Code Block Radius | `16px` | `16px` | Dropdowns, popovers, panels, table frame, code blocks |
| Sidebar Row / Icon Button Radius | `12px` / `14px` | `12px` / `14px` | `ex-app-shell-row` nav items, soft-square icon buttons |
| Engineering Badge Radius | `9999px` | `9999px` | All `sm`/`md`/`lg` status badges (`SHAPE-002`, `SHAPE-003`) |

## Progressive-Loading Index

### References

- [source-design-system.md](./references/source-design-system.md) — Complete supplied Expo Design System specification (authoritative light-theme source).
- [component-shape-system.md](./references/component-shape-system.md) — Phase 40-R9 semantic radius tokens and `SHAPE-001`–`SHAPE-014`.
- [dark-theme-governance.md](./references/dark-theme-governance.md) — Phase 40-R8 zinc & black dark palette and `THEME-001`–`THEME-014`.
- [interactive-outline-system.md](./references/interactive-outline-system.md) — Functional blue outlines, `:focus-visible`, and interactive state hierarchy.
- [badge-system.md](./references/badge-system.md) — Compact `sm`/`md`/`lg` engineering badge sizes and 14 semantic variants.
- [design-tokens.md](./references/design-tokens.md) — Semantic CSS variable mapping, migration notes, and compact overrides.
- [typography.md](./references/typography.md) — Inter (`400`/`700`), negative display tracking, JetBrains Mono / monospace rules.
- [colors-and-themes.md](./references/colors-and-themes.md) — Light/dark/system theme parity, contrast rules, semantic status tones.
- [component-governance.md](./references/component-governance.md) — `@synclab/ui` reuse, buttons, inputs, cards, tables, compact controls.
- [application-shell.md](./references/application-shell.md) — Stationary 52px header/sidebar, `12px` nav rows, 40px aligned footers, resize handle.
- [landing-page.md](./references/landing-page.md) — 60px nav, 1200px container, 64px `-3px` hero, ice-blue wash, honest metrics.
- [authentication-ui.md](./references/authentication-ui.md) — Centered 24px auth card, 36px buttons, animated SVG network extension.
- [dashboard-design.md](./references/dashboard-design.md) — Dense engineering workspaces vs marketing cards, tabular metrics.
- [iconography.md](./references/iconography.md) — Hugeicons centralized registry, size scale, semantic mapping, accessibility.
- [svg-illustrations.md](./references/svg-illustrations.md) — Original SyncLab isometric SVGs, `useId()`, theme-aware fills, reduced motion.
- [motion-design.md](./references/motion-design.md) — Duration tokens (`100ms`–`400ms`), easing curves, drawer/accordion motion, pause-when-hidden.
- [data-visualization.md](./references/data-visualization.md) — Neutral chart chrome, semantic tones, legends, units, zero fake data.
- [code-blocks.md](./references/code-blocks.md) — Shiki dark code surfaces, `13px`/`20px` mono, `24px` marketing / compact embedded.
- [responsive-layout.md](./references/responsive-layout.md) — `320px`–`2560px` matrix, mobile drawer auto-close, short heights, 200% zoom.
- [accessibility.md](./references/accessibility.md) — WCAG 2.2 AA contrast, keyboard navigation, ARIA, focus return, touch targets.
- [loading-and-system-states.md](./references/loading-and-system-states.md) — Startup loader, route skeletons, 404/403/offline/error/recovery UX.
- [overlay-and-scrollbar.md](./references/overlay-and-scrollbar.md) — `modal={false}` non-blocking menus, scroll ownership, `scrollbar-premium`.
- [frontend-performance.md](./references/frontend-performance.md) — Route splitting, selective subscriptions, SVG/bundle budgets, cleanup.
- [documentation-shell.md](./references/documentation-shell.md) — Standalone Phase 40-R10 docs shell & `DOCUI-001`–`DOCUI-015`.
- [mdx-components.md](./references/mdx-components.md) — Reusable docs component registry & safe rendering rules.
- [documentation-navigation.md](./references/documentation-navigation.md) — Single-source docs nav tree, section switcher, and version selector.
- [documentation-typography.md](./references/documentation-typography.md) — Editorial docs typography & heading anchors.
- [documentation-code-blocks.md](./references/documentation-code-blocks.md) — Shiki docs code blocks & local installation honesty.

### Checklists

- [ui-implementation.md](./checklists/ui-implementation.md)
- [component-audit.md](./checklists/component-audit.md)
- [responsive-audit.md](./checklists/responsive-audit.md)
- [accessibility-audit.md](./checklists/accessibility-audit.md)
- [visual-regression-audit.md](./checklists/visual-regression-audit.md)
- [customer-experience-audit.md](./checklists/customer-experience-audit.md)
- [documentation-ui-audit.md](./checklists/documentation-ui-audit.md)

### Templates

- [ui-implementation-plan.md](./templates/ui-implementation-plan.md)
- [component-specification.md](./templates/component-specification.md)
- [ui-audit-report.md](./templates/ui-audit-report.md)
