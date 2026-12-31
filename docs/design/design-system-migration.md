# SyncLab — `DESIGN.md` Migration Report

- **Date:** 2026-12-30
- **Authoritative Spec:** [`DESIGN.md`](../../DESIGN.md) (`DESIGN-001`–`DESIGN-020`)
- **Governance Integration:** [`AGENTS.md`](../../AGENTS.md) (always-on Antigravity workspace rule), [`.agents/skills/synclab-engineering/SKILL.md`](../../.agents/skills/synclab-engineering/SKILL.md), 5 focused references (`design-system`, `design-tokens`, `component-governance`, `responsive-design`, `icon-governance`), and [`design-system-audit.md`](../../.agents/skills/synclab-engineering/checklists/design-system-audit.md).

## 1. Completed Foundation Migrations

| Area                      | Before                                               | After (`DESIGN.md`)                                                                                                                                                                                                                                                            |
| :------------------------ | :--------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Authoritative Spec**    | Scattered Graphite/Geist docs                        | Single root [`DESIGN.md`](../../DESIGN.md) referenced from `AGENTS.md` & `SKILL.md`                                                                                                                                                                                            |
| **Interface Font**        | `@fontsource-variable/geist`                         | **`@fontsource-variable/inter`** (`6.0.1`) via `--font-sans`                                                                                                                                                                                                                   |
| **Code / Mono Font**      | `@fontsource-variable/geist-mono`                    | **`@fontsource-variable/jetbrains-mono`** (`6.0.1`) via `--font-mono` (including `CodeEditor` Monaco fontFamily)                                                                                                                                                               |
| **Light Theme Tokens**    | `#fafafa` bg / `#e4e4e7` borders / `#09090b` primary | **`#ffffff`** canvas, `#fafafa` soft/sidebar, `#f0f0f3` elevated, `#e4e4e7` hairline border, `#c9cdd4` border-strong, `#d4d7dc` neutral-border, `#171717` ink, `#60646c` body, **`#000000`** primary CTA, **`#0d74ce`** inline link blue, `#cfe7ff` / `#a8c8e8` hero-only wash |
| **Radius Scale**          | `md=8px, lg=10px, xl=12px`                           | `md=8px` (controls), **`lg=12px`** (cards/code), **`xl=16px`** (mockups), `xxl=24px`, `pill=9999px` (badges/avatars)                                                                                                                                                           |
| **Landing Hero & Rhythm** | Dark-only editorial hero, `py-20` bands              | Light-mode sky-blue `.sl-hero-wash` + `8px` `.sl-hero-cta` + `#0d74ce` `.sl-inline-link`; Dark mode preserves pill hero & inverted white tile; `py-24` (`96px`) section rhythm                                                                                                 |
| **Scrollbars**            | Inner container rules only                           | Global thin responsive arrow-free scrollbars (`6px` desktop / `4px` mobile & touch)                                                                                                                                                                                            |

## 2. Preserved Dark Mode & Workspace Extensions (`DESIGN-019`)

- **Dark theme:** Retained in `[data-theme='dark']` (`#09090b` canvas, `#111113` sidebar, `#18181b` surface, `#27272a` elevated/border, `#3f3f46` strong border, `#fafafa` ink/primary, `#a1a1aa` muted) through the single `ThemeProvider`.
- **Protected workspace:** Full-width `ApplicationShell` with independent content scrolling (never restricted to `1200px` marketing container width).

## 3. Remaining Optional Refinements (Tracked, Non-Blocking)

- Some studio pages still use `--radius-sm` (`6px`) on buttons inside dense toolbars (migrating individual `Button` base variant from `--radius-sm` to `--radius-md` `8px` can be done cleanly in a follow-up visual pass if desired).
- Inline `<Link>` elements in below-the-fold marketing prose can gradually adopt `sl-inline-link` (`#0d74ce` light mode) over time.
- Full cross-browser Playwright visual regression across `320px–2560px` remains `BLOCKED` locally (Playwright binaries not installed).
