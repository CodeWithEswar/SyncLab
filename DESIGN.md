# SyncLab — Official Visual Design System (`DESIGN.md`)

> Authoritative single source of truth for SyncLab visual design, typography, tokens, component radii, spacing, elevation, and responsive rules (`DESIGN-001`–`DESIGN-020`).
> Aligned to the **Expo Design System** (version `alpha`) — clean-room developer confidence with a near-white canvas washed in a soft ice-blue atmospheric hero gradient, a single near-black ink anchor (`#1c2024`), **Inter** (`400` / `700`), `36px` interactive controls, `24px` cards with stacked soft shadows, and `12px` sidebar navigation rows.
> **SyncLab retains its own original logo, brand identity, `@synclab/ui` (shadcn/ui) components, Hugeicons icon registry, Shiki syntax highlighting, JetBrains Mono for technical/code surfaces, and documented dark-mode extension.**

> [!NOTE]
> **Implementation alignment:** This document defines the target design specification. Some shared tokens in `packages/ui/src/styles/tokens.css` and existing primitives still carry previous values (`#000000`, `#0d74ce`, `8px`/`12px` radii) and should be migrated incrementally without breaking accessibility or unrelated features.

## Overview

- **Surface:** Pure white (`#ffffff`) canvas with a soft ice-blue atmospheric gradient wash (`#eef2f7` → `#ffffff`) **reserved exclusively for the marketing hero band in light mode**.
- **One-Ink System:** Near-black ink (`#1c2024`) serves as primary text, primary CTA fill, inline link color, and polarity-flipped dark-surface background.
- **Typography:** **Inter** carries the interface at every scale using two working weights (`700` display/buttons, `400` body) with tight negative display tracking (`-3px` at `64px`). **JetBrains Mono** (with system monospace fallback) is used across code, CLI, JSON, and telemetry surfaces (`DESIGN-005`).
- **Shape Language:** Two signature radii coexist deliberately — **`36px`** for interactive controls (buttons, CTAs, form inputs) and **`24px`** for cards and dark code blocks — while sidebar nav rows and dropdowns use **`12px`**, and announcement chips, badges, and avatars use **`9999px`**.
- **Elevation:** Stacked two-stop soft card shadow (`0px 3px 6px rgba(0,0,0,0.08), 0px 2px 4px rgba(0,0,0,0.07)`) — barely perceptible, never heavy drops.
- **Color Discipline:** Monochrome ink + gray + canvas, with green (`#f0fdf4` / `#16a34a`) reserved for announcement/status chips and semantic tones reserved strictly for state feedback.
- **Dark Mode Extension:** Derived cleanly from matching semantic tokens in `packages/ui/src/styles/tokens.css` so every component supports both light and dark themes.

## Colors

### Brand, Ink & Surfaces (Light Theme)

| Token              | Value     | Use                                                           |
| :----------------- | :-------- | :------------------------------------------------------------ |
| `primary`          | `#1c2024` | Primary CTA fill, polarity-flipped dark surface, active bar   |
| `on-primary`       | `#ffffff` | Text on primary CTA fill                                      |
| `ink`              | `#1c2024` | Primary headings, body emphasis, nav links                    |
| `body`             | `#60646c` | Sub-headings, supporting copy, footer body                    |
| `mute`             | `#8b8d98` | Placeholders, fine-print captions, disabled states            |
| `hairline`         | `#e5e7eb` | 1px card borders, input borders, nav dividers                 |
| `canvas`           | `#ffffff` | Default page and card surface                                 |
| `canvas-soft`      | `#f8f9fa` | Inset regions, alternate bands, table headers, note boxes     |
| `canvas-blue-wash` | `#eef2f7` | Hero-only ice-blue atmospheric gradient stop (not solid fill) |
| `link`             | `#1c2024` | Inline links (ink-colored; differentiated by hover underline) |
| `dark-surface`     | `#1c2024` | Polarity-flipped dark cards and code blocks                   |
| `on-dark`          | `#ffffff` | Text on dark surfaces                                         |

### Semantic Status

| Token            | Value     | Use                                         |
| :--------------- | :-------- | :------------------------------------------ |
| `success`        | `#30a46c` | Success indicator, synchronized state       |
| `success-soft`   | `#d6f0e0` | Success pill/notification surface           |
| `new-badge-bg`   | `#f0fdf4` | Announcement / "What's new?" chip fill      |
| `new-badge-text` | `#16a34a` | Announcement / "What's new?" chip label     |
| `error`          | `#e5484d` | Destructive actions, form validation errors |
| `error-soft`     | `#fce8e8` | Error state surface                         |
| `warning`        | `#f76b15` | Caution / pending state indicator           |
| `warning-soft`   | `#ffe8d6` | Warning state surface                       |

> [!IMPORTANT]
> Maintain WCAG 2.2 AA contrast (`>= 4.5:1` for normal text). Where `#8b8d98` (`mute`) is used on `#ffffff`, restrict it to large/placeholder/disabled/decorative contexts or darken for normal body copy (`#60646c` or darker).

### Phase 40-R9 Shape System Supersession

- **Buttons, single-line inputs, search fields, select triggers, status badges, segmented controls/tabs, avatars, progress tracks:** `9999px` (`--radius-button`, `--radius-control`, `--radius-badge`, `--radius-pill`). Badge sizes (`sm`/`md`/`lg`) control dimensions and typography independent of radius.
- **Navigation rows & compact toolbar controls:** `12px` (`--radius-navigation`).
- **Soft-square icon buttons (`default`/`lg`):** `14px` (`--radius-icon-button`).
- **Dropdown menus, popovers, engineering panels, textareas, table outer containers, alerts, code blocks:** `16px` (`--radius-menu`, `--radius-panel`, `--radius-code-block`). Do not wrap `<Table>` inside an extra bordered `<Card>` — `<Table>` renders its own single `--radius-panel` frame.
- **Copyable inline ID/hash chips (`CopyableValue`):** `9999px` (`--radius-pill`) with circular copy icon button (replaces legacy `4px` `--radius-xs`).
- **Standard cards, auth card, dialogs, command palette, bottom sheet top corners:** `24px` (`--radius-card`, `--radius-dialog`, `--radius-auth-card`).
- **Inline code & keyboard keycaps (`<Kbd>`):** `6px` (`--radius-inline-code`).

### Dark Theme Extension (Phase 40-R8 — Zinc & Black + Functional Blue)

- App background `#09090b`, sidebar/top nav `#0c0c0e`, card/popover `#18181b`, elevated `#27272a`, hover `#202023`, default border `#27272a`, strong border/input `#3f3f46`, primary text/CTA fill `#fafafa` with `#09090b` text, secondary text `#a1a1aa`, AA subtle copy `#94949e`, placeholder/decorative `#71717a`.
- **Functional blue interaction system:** `#3b82f6` interactive outline, `#60a5fa` keyboard `:focus-visible` ring, `#93c5fd` interactive foreground, `#172554` selected surface (light mode: `#2563eb` / `#1d4ed8` / `#eff6ff`). Ordinary inactive cards stay neutral.
- **Compact engineering badges:** `sm`/`compact` (`4px` radius, `18px` min-height), `md`/`default` (`6px` radius, `22px` min-height), `lg` (`8px` radius, `26px` min-height), with optional `pill` reserved exclusively for marketing announcement chips.
- Hero sky/ice-blue atmospheric wash applies to light mode only and is never miniaturized onto inner sections or dark mode.

### Shared Component & Shell Extensions (`DESIGN-019`)

- The application shell uses a `52px` header, a matching sidebar header, and aligned `40px` footers. Main panel, sidebar, and sheet bodies scroll independently. Keep mobile actions within the viewport and allow page actions to wrap.
- Use `--control-border` (`#80848c` light, `#787881` dark) where an outline must identify a control for non-text contrast, or `hairline` (`#e5e7eb`) on subtle outlined CTAs paired with strong focus rings. Always pair status colors with a text label.
- Compact, standard, and large badges have `20px`, `24px`, and `28px` minimum heights and use `9999px` (`full`) radius. The segmented theme control uses a pill outline.
- Code and terminal surfaces default to dark syntax (`#1c2024` / `--surface-dark`) in either theme, with explicit light syntax available.
- Motion tokens: `100ms` hover feedback, `160ms` standard transitions, `220ms` overlays/accordions, `320ms` complex/drawer transitions. Respect `prefers-reduced-motion` and `:root[data-motion='reduce']` for scroll, CSS, and animated interactions.

## Typography

- **Interface Font:** `Inter Variable`, `Inter`, `-apple-system`, `system-ui`, `sans-serif`
- **Code Font:** `JetBrains Mono Variable`, `JetBrains Mono`, `ui-monospace`, `SFMono-Regular`, `Menlo`, `Monaco`, `Consolas`, `monospace`
- **Working Weights (Expo System):** `700` for display headings, strong emphasis, and buttons; `400` for body copy, nav links, and captions. Avoid intermediate weights (`500`, `600`, `800`) on display text.
- **Case:** Sentence-case for all headlines (uppercase only for small semantic labels/table metadata where appropriate).

| Token            | Size   | Weight | Line Height | Letter Spacing | Use                                |
| :--------------- | :----- | :----: | :---------: | :------------: | :--------------------------------- |
| `display-xl`     | `64px` | `700`  |  `70.4px`   |     `-3px`     | Hero headline                      |
| `display-lg`     | `48px` | `700`  |  `57.6px`   |     `-2px`     | Large section headlines            |
| `display-md`     | `32px` | `700`  |  `38.4px`   |     `-1px`     | Section block headings, titles     |
| `display-sm`     | `24px` | `700`  |  `28.8px`   |    `-0.5px`    | Card-level headlines, tier names   |
| `body-lg`        | `18px` | `400`  |  `25.2px`   |      `0`       | Lead paragraph under hero/sections |
| `body-md`        | `16px` | `400`  |  `22.4px`   |      `0`       | Default body paragraph             |
| `body-md-strong` | `16px` | `700`  |  `22.4px`   |      `0`       | Bold inline body emphasis          |
| `body-sm`        | `14px` | `400`  |  `19.6px`   |      `0`       | Secondary body, nav links, badges  |
| `body-sm-strong` | `14px` | `700`  |  `19.6px`   |      `0`       | Table emphasis, nav CTA equivalent |
| `caption`        | `12px` | `400`  |  `19.2px`   |      `0`       | Footer fine print, metadata        |
| `caption-strong` | `12px` | `700`  |  `19.2px`   |      `0`       | Table column headers, small badges |
| `code`           | `13px` | `400`  |   `20px`    |      `0`       | Code blocks & terminal mockups     |
| `button-md`      | `14px` | `700`  |  `19.6px`   |      `0`       | Nav CTAs, compact/standard buttons |
| `button-lg`      | `16px` | `700`  |  `22.4px`   |      `0`       | Marketing/hero CTAs                |

## Layout & Spacing

- **Base unit:** `4px` strict grid.
- **Spacing tokens:**
  - `xxs`: `4px` · `xs`: `8px` · `sm`: `12px` · `md`: `16px` · `lg`: `24px` · `xl`: `32px` · `2xl`: `40px` · `3xl`: `48px` · `4xl`: `96px` · `5xl`: `144px`.
- **Marketing container:** `~1200px` centered (`32px` horizontal gutters on desktop; `max-w-[1480px]` permitted for the 3-column hero shell).
- **Protected workspace:** Full-width adaptive engineering shell (never restricted to `1200px`).
- **Column patterns:**
  - Hero: single centered column (announcement badge → headline → lead → CTA row → enterprise callout).
  - Feature grid: 3-up desktop, collapsing to 1-up on mobile.
  - Code/app showcase: split 2-column layout (code editor left, preview right).
- **Section rhythm:** `96px` (`4xl`) vertical padding on marketing bands; `144px` (`5xl`) on hero band.
- **Top nav height:** `60px` (marketing) / `52px` (application shell).
- **Card padding:** `24px` (`lg`) on marketing cards; `32px` (`xl`) on feature/auth/modal cards.
- **Button padding:** `16px 32px` (`md xl`) on primary/secondary hero CTAs; `8px 16px` (`xs md`) on nav CTAs.

## Elevation & Depth

| Level                   | Treatment                                                    | Use                                                  |
| :---------------------- | :----------------------------------------------------------- | :--------------------------------------------------- |
| **Level 0 — Flat**      | No shadow, no border                                         | Full-bleed hero band and dark polarity-flipped bands |
| **Level 1 — Hairline**  | `0 0 0 1px #e5e7eb` (`hairline`)                             | Inputs, nav CTA outlines, announcement badge rings   |
| **Level 2 — Soft Card** | `0px 3px 6px rgba(0,0,0,0.08), 0px 2px 4px rgba(0,0,0,0.07)` | Canonical card elevation (marketing, toast, drawer)  |
| **Level 3 — Lifted**    | Soft Card shadow + mild inset hairline ring                  | Feature cards sitting above `canvas-soft` bands      |

## Border Radius Scale

| Expo Token  | Value    | SyncLab CSS Token (`tokens.css`)     | Use                                                         |
| :---------- | :------- | :----------------------------------- | :---------------------------------------------------------- |
| `none`      | `0px`    | `0`                                  | Full-bleed bands, edge-to-edge image frames                 |
| `xs`        | `4px`    | `--radius-xs` (`4px`)                | Inline tags, status dots, micro badges                      |
| `sm`        | `8px`    | `--radius-sm` (`6px` → target `8px`) | Tight UI chrome, small chips, secondary labels              |
| `md`        | `12px`   | `--radius-lg` (`12px`)               | Dropdown menus, **sidebar nav rows (`ex-app-shell-row`)**   |
| `lg`        | `16px`   | `--radius-xl` (`16px`)               | Intermediate nested cards, drawer edges                     |
| `xl`/`card` | `24px`   | `--radius-xxl` (`24px`)              | **Every card, dark code block, modal, auth card, toast**    |
| `button`    | `36px`   | `rounded-[2.25rem]` (`36px`)         | **Every button, CTA, and form input**                       |
| `pill`      | `24px`   | `--radius-xxl` (`24px`)              | Pill-shaped announcement containers & chip elements         |
| `full`      | `9999px` | `--radius-pill` (`9999px`)           | Circular avatars, icon rings, status/new badges, hero strip |

> [!IMPORTANT]
> Keep **button radius (`36px`)** and **card radius (`24px`)** distinct. Do not swap them, and do not collapse buttons to `9999px` full pills unless required by a circular icon-only control.

## Component Specifications

| Component                 | Surface / Color                       | Typography                   | Radius   | Padding / Size            | Notes                                           |
| :------------------------ | :------------------------------------ | :--------------------------- | :------- | :------------------------ | :---------------------------------------------- |
| `nav-bar`                 | `canvas` / `ink`                      | `body-sm`                    | `0px`    | `8px 32px`, height `60px` | Logo left, links center, GitHub + CTAs right    |
| `nav-link`                | transparent / `ink`                   | `body-sm`                    | —        | `8px 12px`                | Center navigation links                         |
| `nav-cta-login`           | `canvas` / `ink` / `hairline` border  | `button-md`                  | `36px`   | `8px 16px`                | Outlined nav login button                       |
| `nav-cta-signup`          | `primary` / `on-primary`              | `button-md`                  | `36px`   | `8px 16px`                | Solid near-black nav primary button             |
| `button-primary`          | `primary` / `on-primary`              | `button-lg`                  | `36px`   | `16px 32px`               | Primary hero/marketing CTA                      |
| `button-secondary`        | `canvas` / `ink` / `hairline` border  | `button-lg`                  | `36px`   | `16px 32px`               | Paired outlined CTA                             |
| `form-input`              | `canvas` / `ink` / `hairline` border  | `body-sm`                    | `36px`   | `8px 16px`, height `40px` | Matches button shape language                   |
| `hero-announcement-badge` | `canvas` / `ink` / `hairline` border  | `body-sm`                    | `9999px` | `4px 12px`                | Wraps `hero-announcement-new-chip`              |
| `badge-new`               | `new-badge-bg` / `new-badge-text`     | `caption-strong`             | `9999px` | `4px 8px`                 | Green status/announcement chip only             |
| `card-marketing`          | `canvas` / `ink`                      | `body-md`                    | `24px`   | `24px`                    | Level 2 soft card shadow                        |
| `card-feature`            | `canvas` / `ink`                      | `body-md`                    | `24px`   | `32px`                    | Level 2 soft card shadow                        |
| `card-dark`               | `dark-surface` / `on-dark`            | `body-md`                    | `24px`   | `32px`                    | Polarity-flipped dark feature card              |
| `code-block`              | `dark-surface` / `on-dark`            | `code`                       | `24px`   | `24px`                    | JetBrains Mono / monospace stack                |
| `ex-app-shell-row`        | `canvas` / `primary` active indicator | `body-sm`                    | `12px`   | `8px 12px`                | Inset left-edge primary ink indicator on active |
| `ex-data-table-cell`      | `canvas-soft` header, `hairline` rows | `caption-strong` / `body-sm` | —        | `8px 16px`                | Crisp tabular chrome                            |
| `ex-auth-form-card`       | `canvas`                              | `body-md`                    | `24px`   | `32px` (`20px` on mobile) | Level 2 shadow, `36px` action buttons inside    |
| `ex-modal-card`           | `canvas`                              | `body-md`                    | `24px`   | `32px`                    | Elevated modal surface                          |
| `ex-empty-state-card`     | `canvas-soft`                         | `body-md`                    | `24px`   | `48px`                    | Generous empty-state illustration frame         |
| `ex-toast`                | `canvas`                              | `body-sm`                    | `24px`   | `8px 16px`                | Level 2 soft card shadow                        |
| `link-inline`             | transparent / `link` (`#1c2024`)      | `body-md`                    | —        | —                         | Underline on hover, not by default              |
| `footer`                  | `canvas` / `body`                     | `body-sm`                    | `0px`    | `96px 32px`               | Multi-column marketing footer                   |

## Do's and Don'ts

### Do

- Use **`36px`** for interactive controls — buttons, CTAs, and form inputs.
- Use **`24px`** for card surfaces, modals, auth cards, toasts, and dark code blocks.
- Use **`12px`** with an inset primary-ink left-edge indicator for sidebar navigation rows (`ex-app-shell-row`).
- Set hero headlines in `display-xl` (`64px`, weight `700`, `-3px` tracking, `70.4px` line-height).
- Keep the ice-blue atmospheric gradient (`#eef2f7` → `#ffffff`) exclusively on the light-mode hero band.
- Maintain the one-ink system (`#1c2024`) in light mode (and inverted `#fafafa`/`#ffffff` in dark mode).
- Use weight `700` for display/buttons and `400` for body copy.
- Reserve the green badge palette (`#f0fdf4` / `#16a34a`) for announcement/status signals only.

### Don't

- Don't use `9999px` full-pill radius for rectangular buttons or inputs — use `36px`.
- Don't swap button radius (`36px`) and card radius (`24px`).
- Don't introduce decorative link-blue hues or extra accent splashes in the marketing chrome.
- Don't apply heavy drop shadows — stick to the two-stop soft card shadow (`7–8%` black opacity).
- Don't use intermediate display weights (`500`, `600`, `800`) on headings.
- Don't miniaturize the hero gradient onto cards, headers, or dark mode.

## Permanent Rules (`DESIGN-001`–`DESIGN-020`)

- **DESIGN-001:** Always read `DESIGN.md` before frontend implementation.
- **DESIGN-002:** `DESIGN.md` is the authoritative visual specification.
- **DESIGN-003:** Use centralized semantic design tokens (`tokens.css`).
- **DESIGN-004:** Use **Inter** for interface typography.
- **DESIGN-005:** Use **JetBrains Mono** for technical and code content.
- **DESIGN-006:** Reuse existing **shadcn/ui** (`@synclab/ui`) components.
- **DESIGN-007:** Use correct semantic **Hugeicons**.
- **DESIGN-008:** Preserve consistent component radii (`36px` buttons/inputs, `24px` cards/code, `12px` sidebar nav rows, `9999px` badges/avatars).
- **DESIGN-009:** Reserve primary near-black ink (`#1c2024`) for primary actions in the light theme.
- **DESIGN-010:** Keep inline links ink-colored (`#1c2024`) in light mode with hover underline (never bright blue CTAs).
- **DESIGN-011:** Reserve the ice-blue atmospheric gradient (`#eef2f7` → `#ffffff`) for the light-mode marketing hero only.
- **DESIGN-012:** Avoid unnecessary glassmorphism, heavy shadows, and decorative effects.
- **DESIGN-013:** Preserve responsive layouts from `320px` through `2560px`.
- **DESIGN-014:** Preserve independent application content scrolling (`ApplicationShell`).
- **DESIGN-015:** Prevent overlay-induced layout shifts (`modal={false}` on non-blocking menus).
- **DESIGN-016:** Preserve WCAG 2.2 AA accessibility and keyboard interactions.
- **DESIGN-017:** Preserve existing synchronization, auth, routing, and business functionality.
- **DESIGN-018:** Do not introduce competing design systems or icon libraries.
- **DESIGN-019:** Document necessary design-system extensions explicitly.
- **DESIGN-020:** Every UI implementation requires a design compliance audit.
