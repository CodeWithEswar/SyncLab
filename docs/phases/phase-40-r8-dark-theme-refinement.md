# SyncLab — Phase 40-R8: Zinc & Black Dark Theme, Blue Outlines & Compact Badges

## 1. Summary

Phase 40-R8 replaces SyncLab's blue-gray dark surfaces with a neutral **black and zinc** hierarchy (`#09090b` canvas, `#0c0c0e` sidebar/top nav, `#18181b` cards/popovers, `#27272a` elevated/default borders, `#3f3f46` strong borders/inputs), reserves **blue** strictly for functional interaction/selection/focus indicators (`#3b82f6` outline, `#60a5fa` focus ring, `#172554` selected tint in dark mode; `#2563eb` / `#1d4ed8` / `#eff6ff` in light mode), introduces compact medium engineering badges (`6px` radius, `22px` min-height, 14 semantic variants), and preserves the Expo-inspired light theme and all existing application functionality.

## 2. Previous Theme Inconsistencies Addressed

- Blue-gray dark surfaces (`#111315`, `#171a1d`, `#1c2024`, `#23272b`, `#30363d`) replaced with neutral zinc & black (`#09090b`, `#0c0c0e`, `#18181b`, `#27272a`, `#3f3f46`).
- Oversized default pill engineering badges replaced with compact `sm` (`4px`), default `md` (`6px`), and `lg` (`8px`) variants while keeping `pill` opt-in strictly for marketing announcement chips (`EditorialHero.tsx`).
- Boot HTML background in `apps/web/index.html` updated from `#111113` to `#09090b` (dark) and `#1c2024` (light foreground) to eliminate dark-theme reload flash.
- Dark scrollbar thumb updated to zinc-700 (`#3f3f46`) / hover zinc-600 (`#52525b`) in `scrollbars.css`.
- `Button` `outline` variant, `Checkbox`, `RadioGroupItem`, focused inputs (`forms/index.tsx`), and active `SidebarMenuButton` left-edge indicator now use the centralized functional blue tokens (`--interactive-outline`, `--interactive-foreground`, `--ring`).

## 3. Updated Semantic Tokens & Shared Components

- **`packages/ui/src/styles/tokens.css`:** Implemented the complete dark zinc/black palette, functional blue tokens, semantic dark/light badge tokens, `--sidebar-accent-foreground`, `--sidebar-ring`, `--surface-base`, `--surface-raised`, `--text-primary`, `--text-secondary`, `--text-subtle` (`#71717a` for placeholders/decorative; `--foreground-subtle: #94949e` preserved for AA normal text contrast), `--badge-radius: var(--radius-sm)` (`6px`).
- **`packages/ui/src/styles/index.css`:** Exposed new Tailwind `@theme inline` mappings (`--color-interactive-outline`, `--color-interactive-foreground`, `--color-selected-background`, `--color-sidebar-accent-foreground`, `--color-sidebar-ring`, `--color-canvas-soft`, `--color-canvas-blue-wash`, `--color-surface-base`, `--color-surface-raised`, `--color-text-*`, `--color-*-soft`).
- **`packages/ui/src/styles/scrollbars.css`:** Updated dark scrollbar thumb/hover/active to zinc-700/600/500 (`#3f3f46` / `#52525b` / `#71717a`).
- **`packages/ui/src/foundations/tokens/index.ts`:** Mirrored updated zinc/black + blue tokens in `GRAPHITE_DARK_TOKENS` and `GRAPHITE_LIGHT_TOKENS` (export names retained for backwards compatibility).
- **`packages/ui/src/components/primitives/Badge.tsx`:** Added `sm`/`compact` (`18px` min-h, `4px` radius), `md`/`default` (`22px` min-h, `6px` radius — default), `lg` (`26px` min-h, `8px` radius), optional `pill` prop, and semantic tones (`default`, `neutral`, `success`, `warning`, `danger`, `error`, `info`, `conflict`, `outline`, `running`, `offline`, `experimental`, `deprecated`, `protected`, `local`, `cloud`).
- **`packages/ui/src/components/primitives/Button.tsx`:** Updated `outline` variant to functional blue outline (`border-[var(--interactive-outline)] text-[var(--interactive-foreground)]`).
- **`packages/ui/src/components/forms/index.tsx`:** Applied blue focus border/ring on inputs and blue checked states on `Checkbox` and `RadioGroupItem`.
- **`packages/ui/src/components/layout/Sidebar.tsx`:** Updated active nav row surface to `--sidebar-accent` (`#18181b` dark) with blue left-edge indicator (`--interactive-outline`) and `--sidebar-ring` focus ring.
- **`apps/web/src/features/landing/components/EditorialHero.tsx`:** Passed `pill` explicitly to the marketing announcement badge to keep it separate from engineering status badges.
- **`apps/web/src/dev/DesignSystemLab.tsx`:** Expanded the badge showcase to render `sm`, `md`, `lg`, `outline`, `pill`, and all semantic engineering variants using the real shared `Badge` component.
- **`packages/ui/tests/components.test.tsx`:** Updated the badge contract test to assert `sm`/`compact` (`rounded-[var(--radius-xs)]`), default `md` (`rounded-[var(--radius-sm)]`), `lg` (`rounded-[var(--radius-md)]`), `pill` (`rounded-full`), and `StatusIndicator` tone mapping.

## 4. Design Skill & Governance Updates

- Added **`.agents/skills/synclab-design-system/references/`**:
  - `dark-theme-governance.md` (`THEME-001`–`THEME-014`)
  - `interactive-outline-system.md`
  - `badge-system.md`
- Updated existing references: `colors-and-themes.md`, `design-tokens.md`, `component-governance.md`, `application-shell.md`, `accessibility.md`, `overlay-and-scrollbar.md`, and corrected shifted content in `landing-page.md` and `authentication-ui.md` (verified headings across all 22 reference files).
- Updated **`.agents/skills/synclab-design-system/SKILL.md`**, **`.agents/rules/synclab-design-governance.md`** (`THEME-001`–`THEME-014`), and root **`DESIGN.md`**.

## 5. Verification Gates

| Gate                                                           | Command / Scope                                                                         |          Status          | Evidence                                                                                                              |
| :------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :----------------------: | :-------------------------------------------------------------------------------------------------------------------- |
| Build `@synclab/ui`                                            | `pnpm --filter @synclab/ui build`                                                       |          `PASS`          | `tsc -p tsconfig.build.json` exited `0`                                                                               |
| Package boundaries                                             | `pnpm check:boundaries`                                                                 |          `PASS`          | 15 workspace packages, 0 violations                                                                                   |
| Shared package exports                                         | `pnpm check:exports`                                                                    |          `PASS`          | 575 source files across 12 packages                                                                                   |
| Documentation integrity                                        | `pnpm check:docs`                                                                       |          `PASS`          | 340 markdown files, 372 internal links, 0 errors                                                                      |
| Formatting (changed files)                                     | `prettier --write`                                                                      |          `PASS`          | All modified files formatted                                                                                          |
| ESLint (changed TS/TSX files)                                  | `eslint`                                                                                |          `PASS`          | 0 errors (3 pre-existing `react-refresh/only-export-components` warnings on `Sidebar.tsx`, `Badge.tsx`, `Button.tsx`) |
| Typecheck (`@synclab/web`)                                     | `pnpm --filter @synclab/web typecheck`                                                  |          `PASS`          | `tsc --noEmit` exited `0`                                                                                             |
| Unit tests (`@synclab/ui`)                                     | `vitest run tests/exports.test.ts tests/components.test.tsx tests/code-system.test.tsx` |          `PASS`          | 26/26 passed                                                                                                          |
| Unit tests (`@synclab/web`)                                    | `vitest run src/__tests__/app.test.tsx src/__tests__/landing-page.test.tsx`             |          `PASS`          | 30/30 passed (including `axe-core` checks)                                                                            |
| Live multi-viewport screenshots (`320px`–`2560px`) & 200% zoom | Browser automation                                                                      |        `BLOCKED`         | No headless browser capture run in this terminal                                                                      |
| Full studio hardcoded-hex sweep                                | `apps/web/src/features/*`                                                               |      `NOT IN SCOPE`      | Tracked in Phase 40-R7 migration matrix for incremental follow-up                                                     |
| Pre-existing `system-states.test.tsx`                          | `@synclab/ui`                                                                           | `BLOCKED / PRE-EXISTING` | Earlier unrelated `[path]` multi-match failure left untouched                                                         |

## 6. Remaining Blockers & Scope Honesty

- **Before/after browser screenshots** across `320px`–`2560px` and 200% zoom were not captured from this terminal (`BLOCKED`). Inspect `/overview`, `/auth/sign-in`, `/dev/design-system`, and `/` in both dark and light modes.
- **No layout gutter bug fix was applied blindly** — no duplicate sidebar offset was found in `ApplicationShell.tsx` / `Sidebar.tsx` during inspection; the reported empty gutter should be re-checked live in the browser against persisted `localStorage` sidebar width and `min-w-0` container rules on the affected route.
- **No next phase was started automatically.**
