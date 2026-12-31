# SyncLab — Phase 40-R7: Permanent Expo-Inspired Design System & Governance

## 1. Summary

Phase 40-R7 establishes the supplied **Expo Design System** specification as SyncLab's authoritative visual design language, installs the permanent reusable Antigravity skill `synclab-design-system` and always-on governance rule `synclab-design-governance.md`, aligns root `DESIGN.md` and centralized CSS/TS semantic tokens (`tokens.css`, `foundations/tokens/index.ts`), and records an honest repository-wide Migration Matrix.

SyncLab retains its own brand identity, SVG logo, `@synclab/ui` (shadcn/ui) architecture, Hugeicons registry, Shiki syntax highlighting, JetBrains Mono for technical/code surfaces, and documented dark/system theme adaptation. No Expo or React Native packages were installed.

## 2. Actual Antigravity Installation Paths

Verified against Antigravity's customization discovery specification (`agy-customizations`):

- **Always-on governance rule:** `.agents/rules/synclab-design-governance.md` (`trigger: always_on`, registers `UI-001`–`UI-030`).
- **Workspace instruction entry point:** `AGENTS.md` (updated to require dual activation of `synclab-engineering` + `synclab-design-system` and root `DESIGN.md`).
- **Permanent skill root:** `.agents/skills/synclab-design-system/`
  - `SKILL.md` — concise activation workflow, quick token table, progressive-loading index.
  - `references/` (19 files):
    - `source-design-system.md` (complete supplied Expo Design System specification)
    - `design-tokens.md`, `typography.md`, `colors-and-themes.md`, `component-governance.md`, `application-shell.md`, `landing-page.md`, `authentication-ui.md`, `dashboard-design.md`, `iconography.md`, `svg-illustrations.md`, `motion-design.md`, `data-visualization.md`, `code-blocks.md`, `responsive-layout.md`, `accessibility.md`, `loading-and-system-states.md`, `overlay-and-scrollbar.md`, `frontend-performance.md`
  - `checklists/` (6 files): `ui-implementation.md`, `component-audit.md`, `responsive-audit.md`, `accessibility-audit.md`, `visual-regression-audit.md`, `customer-experience-audit.md`
  - `templates/` (3 files): `ui-implementation-plan.md`, `component-specification.md`, `ui-audit-report.md`
- **Cross-linked engineering skill:** `.agents/skills/synclab-engineering/SKILL.md` (updated `Shared UI component governance` section to reference `synclab-design-system` and `synclab-design-governance.md`).

### Skill Activation Verification

- Discovery path matches the existing `.agents/skills/<name>/SKILL.md` convention used by all 16 existing SyncLab skills and `.agents/rules/*.md` supported by Antigravity.
- Live slash/auto-activation in a brand-new conversation session was **not executed** in this terminal (`BLOCKED` — requires opening a new session to verify UI discovery list).

## 3. Approved Design Tokens & Shared Changes

Updated in this phase:

- **`DESIGN.md`:** Aligned to the Expo Design System (`#1c2024` primary/ink/dark surface, `#ffffff` canvas, `#f8f9fa` soft canvas, `#eef2f7` hero-only ice-blue wash, `#e5e7eb` hairline, `#60646c` body, `#8b8d98` mute, Inter `400`/`700`, `-3px` `64px` display-xl, `36px` button/input radius, `24px` card/modal radius, `12px` sidebar/menu radius, `9999px` badges/avatars, stacked soft card shadow, dark-mode extension, `DESIGN-001`–`DESIGN-020`).
- **`packages/ui/src/styles/tokens.css`:** Migrated light and dark semantic variables to the Expo-inspired palette, added `--canvas-soft`, `--canvas-blue-wash`, `--text-mute`, `--shadow-card`, `--radius-card` (`24px`), `--radius-button` (`36px`), and `--radius-menu` (`12px`), keeping WCAG 2.2 AA contrast for normal text (`--foreground-subtle: #60646c` light, `#9ba1a6` dark).
- **`packages/ui/src/foundations/tokens/index.ts`:** Updated token values while preserving `GRAPHITE_DARK_TOKENS` and `GRAPHITE_LIGHT_TOKENS` export names for backwards compatibility with `DesignSystemLab.tsx` and external consumers.
- **Prior session UI polish retained cleanly:**
  - Smooth open/exit drawer slide & backdrop fade + collapsible accordion height animations (`overlays/index.tsx`, `styles/index.css`, `PublicHeader.tsx`, `Sidebar.tsx`).
  - Auto-close mobile drawers on desktop resize via `matchMedia` (`PublicHeader.tsx`, `Sidebar.tsx`, `WorkspaceLayout.tsx`) with regression test in `landing-page.test.tsx`.
  - Compact `ThemeSwitcher` dropdown (`Auto` / `Light` / `Dark`) using Hugeicons `MoonEclipseIcon` (`navigation/index.tsx`, `icons/index.tsx`).
  - Slim `2px` sidebar resize rail with centered dotted grip (`gripVertical`, `DragDropVerticalIcon`) outside `<aside>` clipping (`Sidebar.tsx`).
  - `24px` → `16px` concentric dropdown cards with dot-grid right-edge shading and `36px` `signIn` CTA (`ApplicationShell.tsx`), semantic `signOut` icon, `24px` modals/CommandPalette with `scrollbar-premium`, circular/pill `Kbd` keycaps, responsive `Alert` action layout, and mobile Sign-In spacing polish.

## 4. Legacy Design Conflicts & Automated Scan Evidence

Automated PowerShell scan across repository source files:

| Metric                                                                                                   | Count | Observation                                                                                      |
| :------------------------------------------------------------------------------------------------------- | :---: | :----------------------------------------------------------------------------------------------- |
| `apps/web/src` hardcoded hex matches                                                                     | `179` | Includes intentional SVG/brand marks (`GoogleMark`, `TechnologyMarks`) and legacy feature styles |
| `packages/ui/src` hardcoded hex matches (excl. `tokens.css`, `foundations/tokens`, `foundations/syntax`) | `46`  | Should be audited incrementally for semantic token substitution                                  |
| `apps/web/src` `radius-md` (`8px`) references                                                            | `16`  | Legacy control/surface radii pending gradual review                                              |
| `apps/web/src` `radius-lg` (`12px`) references                                                           | `11`  | Matches `ex-app-shell-row` / menus; cards pending migration to `24px` where appropriate          |
| `apps/web/src` `radius-xxl` / `36px` references                                                          | `22`  | Applied on auth, header, dropdown cards, CommandPalette                                          |

## 5. Application Migration Matrix

| Surface                                                                                        | Status                  | Notes                                                                                                                                          |
| :--------------------------------------------------------------------------------------------- | :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- |
| Design governance (`AGENTS.md`, `.agents/rules/`, `.agents/skills/synclab-design-system/`)     | **Compliant**           | Installed with verbatim source spec, 19 references, 6 checklists, 3 templates                                                                  |
| Semantic tokens (`tokens.css`, `foundations/tokens/index.ts`)                                  | **Compliant**           | Light & dark Expo-inspired palette, shadows, radii, AA foreground contrast                                                                     |
| `ApplicationShell` (sidebar, header cluster, dropdowns, resize rail, mobile sheet)             | **Compliant**           | `52px`/`40px` alignment, `36px` header controls, `12px` nav rows, `24px`→`16px` card dropdowns, `ThemeSwitcher` dropdown                       |
| `CommandPalette` & shared overlays (`Dialog`, `AlertDialog`, `CommandDialog`, `Drawer`, `Kbd`) | **Compliant**           | `24px` modal radius, `scrollbar-premium`, smooth enter/exit animations, pill `Kbd`                                                             |
| Auth UI (`SignInPage`, `AuthLayout`, `GoogleSignInButton`)                                     | **Compliant**           | `24px` card, `36px` buttons, semantic tokens (Google “G” mark preserved), mobile spacing, animated SVG background extension (`UI-030`)         |
| `Alert` (`feedback/index.tsx`)                                                                 | **Compliant**           | Compact responsive inline action wrapping                                                                                                      |
| Global primitives (`Button`, `Input`, `Select`, `Card`)                                        | **Partially compliant** | Semantic tokens active; default global radii remain `8px`/`12px` for dense studio compatibility until explicit compact/marketing variant split |
| Public Landing Page (`PublicHeader`, hero, sections, `PublicFooter`)                           | **Partially compliant** | Smooth mobile drawer + resize fix applied; hero typography weights/tracking & section card radii need dedicated audit pass                     |
| `DesignSystemLab` (`apps/web/src/dev/DesignSystemLab.tsx`)                                     | **Requires migration**  | Update showcase demos & token labels to display Expo-aligned `36px`/`24px` examples in both themes                                             |
| 30+ Engineering Studios (`apps/web/src/features/*`)                                            | **Requires migration**  | Audit hardcoded hex values, dense vs marketing card radii, and table styling incrementally                                                     |
| Documentation Portal (`apps/web/src/features/docs`)                                            | **Partially compliant** | Uses shared tokens/Shiki; typography/card radii review pending                                                                                 |
| System States (`packages/ui/src/components/system-states/`)                                    | **Partially compliant** | Uses shared tokens & SVGs; align empty/error card frames with `24px` `canvas-soft` spec where applicable                                       |
| Visual screenshots across 10 viewports (`320px–2560px`)                                        | **Blocked**             | Headless browser/Playwright visual capture not executed in this terminal                                                                       |

## 6. Verification Gates

| Gate                                                           | Command / Scope                                                                                  |          Status          | Real Output Summary                                                                                                                     |
| :------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- | :----------------------: | :-------------------------------------------------------------------------------------------------------------------------------------- |
| Build `@synclab/ui`                                            | `pnpm --filter @synclab/ui build`                                                                |          `PASS`          | `tsc -p tsconfig.build.json` exited `0`                                                                                                 |
| Package boundaries                                             | `pnpm check:boundaries`                                                                          |          `PASS`          | 15 workspace packages verified, 0 violations                                                                                            |
| Shared package exports                                         | `pnpm check:exports`                                                                             |          `PASS`          | 575 source files across 12 packages passed                                                                                              |
| Documentation integrity                                        | `pnpm check:docs`                                                                                |          `PASS`          | 340 markdown files, 372 internal links, 0 errors                                                                                        |
| Formatting (changed token files)                               | `prettier --write packages/ui/src/styles/tokens.css packages/ui/src/foundations/tokens/index.ts` |          `PASS`          | Both files unchanged / already formatted                                                                                                |
| ESLint (changed TS token file)                                 | `pnpm --filter @synclab/ui exec eslint src/foundations/tokens/index.ts`                          |          `PASS`          | 0 errors, 0 warnings                                                                                                                    |
| Typecheck (`@synclab/web`)                                     | `pnpm --filter @synclab/web typecheck`                                                           |          `PASS`          | `tsc --noEmit` exited `0`                                                                                                               |
| Typecheck (`@synclab/ui`)                                      | `pnpm --filter @synclab/ui typecheck`                                                            | `BLOCKED / PRE-EXISTING` | Earlier run failed on unrelated pre-existing `src/components/feedback/index.tsx(12,1)` unused `Spinner` report; not re-run in this step |
| Unit tests (`@synclab/ui`)                                     | `vitest run tests/exports.test.ts tests/components.test.tsx tests/code-system.test.tsx`          |          `PASS`          | 26/26 passed (3 test files)                                                                                                             |
| Unit tests (`@synclab/web`)                                    | `vitest run src/__tests__/app.test.tsx src/__tests__/landing-page.test.tsx`                      |          `PASS`          | 30/30 passed (2 test files, including `axe-core` checks)                                                                                |
| Full `system-states.test.tsx` (`@synclab/ui`)                  | Earlier run                                                                                      |  `FAIL (PRE-EXISTING)`   | 1 unrelated failure (`Found multiple elements with the text: /\[path\]/`) — untouched                                                   |
| Live multi-viewport screenshots (`320px`–`2560px`) & 200% zoom | Manual/E2E browser                                                                               |        `BLOCKED`         | No browser automation executed in this task                                                                                             |
| Performance benchmarks                                         | Before/after bundle or render measurements                                                       |     `NOT APPLICABLE`     | Governance & CSS token alignment phase; no runtime dependencies added                                                                   |
| Security verification                                          | Secret scan via `check:docs` + boundary check; zero auth/RLS/API edits                           |          `PASS`          | 0 secret patterns, 0 boundary violations, auth/guest boundaries untouched                                                               |

## 7. Remaining Findings & Next Recommended Scope

- **P2 (Open):** `apps/web/src` and `packages/ui/src` contain legacy hardcoded hex colors (`179` / `46` regex matches, including legitimate brand SVGs) — triage in a dedicated studio migration pass.
- **P2 (Open):** Global `Button`, `Input`, and `Card` primitives still default to compact radii (`8px`/`12px`); introduce explicit standard (`36px`/`24px`) vs compact (`8px`/`12px`) variants incrementally while checking all studios visually.
- **P2 (Open):** `DesignSystemLab.tsx` needs updated Expo showcase previews and token documentation.
- **P3 (Open):** Verify live skill discovery in a fresh Antigravity session and capture multi-viewport screenshots (`320px`–`2560px`) in light and dark modes.
- **P3 (Open):** Fix the pre-existing `packages/ui/tests/system-states.test.tsx` multiple `[path]` matcher in a dedicated test-fix task.

**No next phase was started automatically.**
