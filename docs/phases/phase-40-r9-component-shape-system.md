# SyncLab — Phase 40-R9: Expo-Inspired Component Shape System

## 1. Summary

Phase 40-R9 replaces conventional rectangular `rounded-md` component defaults and previous `6px` badge rounding with the softer Expo-inspired shape system while preserving the Phase 40-R8 black & zinc dark theme, functional blue outlines, Inter typography, Hugeicons registry, original SVG assets, authentication, routing, and synchronization engines.

## 2. Semantic Radius Tokens (`packages/ui/src/styles/tokens.css`)

| Token                  |  Value   | Use                                                                  |
| :--------------------- | :------: | :------------------------------------------------------------------- |
| `--radius-none`        |  `0px`   | Full-bleed bands, edge-to-edge frames                                |
| `--radius-inline-code` |  `6px`   | Inline `<code>` and `<Kbd>` keycaps                                  |
| `--radius-compact`     |  `8px`   | Micro indicators, checkboxes                                         |
| `--radius-navigation`  |  `12px`  | Sidebar rows, compact toolbar buttons, menu/select items, tooltips   |
| `--radius-icon-button` |  `14px`  | Soft-square navigation icon buttons (`default`/`lg`)                 |
| `--radius-menu`        |  `16px`  | Dropdown menus, select popovers, popovers                            |
| `--radius-panel`       |  `16px`  | Engineering panels, textareas, table outer container, alerts         |
| `--radius-code-block`  |  `16px`  | Standalone code blocks                                               |
| `--radius-card`        |  `24px`  | Standard cards and `Surface`                                         |
| `--radius-dialog`      |  `24px`  | `Dialog`, `AlertDialog`, `CommandPalette`, bottom sheet top corners  |
| `--radius-auth-card`   |  `24px`  | Authentication card                                                  |
| `--radius-control`     | `9999px` | Single-line `Input`, `SearchInput`, `NumberInput`, `Select` trigger  |
| `--radius-button`      | `9999px` | Standard `Button` (`primary`, `secondary`, `outline`, `ghost`, etc.) |
| `--radius-badge`       | `9999px` | All standard `Badge` sizes (`sm`/`compact`, `md`/`default`, `lg`)    |
| `--radius-pill`        | `9999px` | Avatars, progress tracks, segmented controls/tabs containers         |

`--badge-radius` now aliases `var(--radius-badge)` (`9999px`). Legacy `--radius-xs`..`--radius-xxl` remain as compatibility aliases.

## 3. Migrated Shared `@synclab/ui` Components

- **`primitives/Button.tsx`:** Standard variants use `rounded-[var(--radius-button)]` (`9999px`). `compact` buttons use `rounded-[var(--radius-navigation)]` (`12px`). Icon-only buttons (`variant="icon"`) use soft-square `12px` (`compact`/`sm`) and `14px` (`default`/`lg`).
- **`primitives/Badge.tsx`:** All sizes (`sm`/`compact` `20px` min-h, `md`/`default` `24px` min-h `px-3 py-1`, `lg` `28px` min-h) inherit `rounded-[var(--radius-badge)]` (`9999px`) independent of size (`SHAPE-002`, `SHAPE-003`).
- **`primitives/Card.tsx`:** `Card` and `Surface` updated to `rounded-[var(--radius-card)]` (`24px`).
- **`primitives/Kbd.tsx`:** Updated to `rounded-[var(--radius-inline-code)]` (`6px`).
- **`forms/index.tsx`:** Single-line inputs and `Select` triggers use `rounded-[var(--radius-control)]` (`9999px`); `Textarea` uses `rounded-[var(--radius-panel)]` (`16px`); `Select` menu uses `rounded-[var(--radius-menu)]` (`16px`) with `rounded-[var(--radius-navigation)]` (`12px`) items.
- **`navigation/index.tsx`:** `TabsList`, `TabsTrigger`, and `SegmentedControl` container/segments updated to `rounded-full`.
- **`overlays/index.tsx`:** `DropdownMenuContent`, `PopoverContent`, `ContextMenuContent` use `rounded-[var(--radius-menu)]` (`16px`); menu items use `rounded-[var(--radius-navigation)]` (`12px`); dialogs keep `24px`.
- **`layout/index.tsx`:** `Panel` updated to `rounded-[var(--radius-panel)]` (`16px`).
- **`data-display/index.tsx`:** `Table` outer container updated to `rounded-[var(--radius-panel)]` (`16px`).
- **`code/CodeBlock.tsx` & `code/InlineCode.tsx`:** `CodeBlock` uses `rounded-[var(--radius-code-block)]` (`16px`); `InlineCode` uses `rounded-[var(--radius-inline-code)]` (`6px`).
- **`feedback/index.tsx`:** `Alert` updated to `rounded-[var(--radius-panel)]` (`16px`).
- **`styles/index.css`:** Bottom sheet (`data-edge='bottom'`) top corners set to `var(--radius-card)` (`24px`).
- **Auth & showcase cleanup:** Removed redundant `rounded-[2.25rem]` overrides on `GoogleSignInButton.tsx` and `SignInPage.tsx` (now inheriting `--radius-button`); updated `DesignSystemLab.tsx` badge size labels (`Small`, `Medium`, `Large`).

## 4. Legacy Radius Audit

| Scope             | `rounded-sm` | `rounded-md` |          `--radius-md`           |
| :---------------- | :----------: | :----------: | :------------------------------: |
| `packages/ui/src` |     `0`      |     `0`      |    `16` (compatibility refs)     |
| `apps/web/src`    |     `1`      |     `60`     | — (incremental studio follow-up) |

Per `SHAPE-008` and `SHAPE-009`, remaining feature-level `rounded-md` classes in `apps/web/src` were intentionally **not** bulk-replaced blindly; migrate them incrementally during page-level visual passes.

## 5. Design Governance Updates

- Added **`.agents/skills/synclab-design-system/references/component-shape-system.md`** (`SHAPE-001`–`SHAPE-014`).
- Updated **`.agents/rules/synclab-design-governance.md`** (`SHAPE-001`–`SHAPE-014`), **`.agents/skills/synclab-design-system/SKILL.md`**, **`.agents/skills/synclab-design-system/references/badge-system.md`**, and root **`DESIGN.md`**.

## 6. Verification Gates

| Gate                                         | Command / Scope                                                                         |          Status          | Evidence                                                                           |
| :------------------------------------------- | :-------------------------------------------------------------------------------------- | :----------------------: | :--------------------------------------------------------------------------------- |
| Build `@synclab/ui`                          | `pnpm --filter @synclab/ui build`                                                       |          `PASS`          | `tsc -p tsconfig.build.json` exited `0`                                            |
| Package boundaries                           | `pnpm check:boundaries`                                                                 |          `PASS`          | 15 workspace packages, 0 violations                                                |
| Shared package exports                       | `pnpm check:exports`                                                                    |          `PASS`          | 575 source files across 12 packages                                                |
| Documentation integrity                      | `pnpm check:docs`                                                                       |          `PASS`          | 340 markdown files, 372 internal links, 0 errors                                   |
| Formatting (19 changed files)                | `prettier --write`                                                                      |          `PASS`          | All 19 files formatted cleanly                                                     |
| ESLint (13 changed UI/test files)            | `eslint`                                                                                |          `PASS`          | 0 errors (2 pre-existing `react-refresh` warnings on `Badge.tsx` and `Button.tsx`) |
| Typecheck (`@synclab/web`)                   | `pnpm --filter @synclab/web typecheck`                                                  |          `PASS`          | `tsc --noEmit` exited `0`                                                          |
| Unit tests (`@synclab/ui`)                   | `vitest run tests/exports.test.ts tests/components.test.tsx tests/code-system.test.tsx` |          `PASS`          | 26/26 passed (updated fully rounded badge contract test)                           |
| Unit tests (`@synclab/web`)                  | `vitest run src/__tests__/app.test.tsx src/__tests__/landing-page.test.tsx`             |          `PASS`          | 30/30 passed (including `axe-core` checks)                                         |
| Live screenshots (`320px–1920px`, 200% zoom) | Browser automation                                                                      |        `BLOCKED`         | No headless browser capture run in this terminal                                   |
| Full studio `rounded-md` migration           | `apps/web/src/features/*` (`60` refs)                                                   |          `OPEN`          | Tracked for incremental per-studio migration                                       |
| Pre-existing `system-states.test.tsx`        | `@synclab/ui`                                                                           | `BLOCKED / PRE-EXISTING` | Earlier unrelated `[path]` multi-match failure left untouched                      |

**No next phase was started automatically.**
