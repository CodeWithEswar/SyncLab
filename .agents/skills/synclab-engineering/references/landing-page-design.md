# SyncLab — Public Landing Page Governance (`LANDING-001`–`015`)

Permanent standards for SyncLab's public product landing page and interactive storytelling surface.

- **LANDING-001 — Separate document scrolling:** The public landing page renders outside `ApplicationShell` so visitors get natural vertical document scrolling without workspace sidebar/status-bar chrome.
- **LANDING-002 — Graphite visual parity:** Use SyncLab's existing Graphite CSS tokens (`--background`, `--surface`, `--border`, `--foreground`, semantic tones) for both dark and light themes via `@synclab/ui`.
- **LANDING-003 — Original vector artwork only:** All technical diagrams and isometric illustrations must be original inline/local SVG using theme CSS variables. Never hotlink third-party imagery or present fabricated UI screenshots.
- **LANDING-004 — Honest engineering evidence:** Display only verified repository facts (test results, measured Phase 37 SQLite/bundle baselines, live RLS table counts, prerelease status). Never invent stars, downloads, customers, testimonials, or uptime percentages.
- **LANDING-005 — Zero duplicate sync engines:** Interactive landing demos must reuse `@synclab/core` models (`RECRUITER_DEMO_STEPS`, `simulateDuplicateDeliveryInventory`) rather than reimplementing protocol or synchronization logic.
- **LANDING-006 — Distributed systems honesty:** Clearly state at-least-once delivery with transactional idempotency; never claim exactly-once network delivery or automatic lossless conflict resolution.
- **LANDING-007 — Lazy code-splitting:** Load the landing route lazily so the workspace entry bundle remains well under the Phase 37 `220 kB` gzipped budget.
- **LANDING-008 — Compact sticky public navigation:** Provide a restrained sticky header with non-modal `DropdownMenu` (`modal={false}`) menus and an accessible mobile `Sheet` drawer.
- **LANDING-009 — Theme toggle parity:** Reuse `ThemeProvider` / `useTheme()` so visitors can switch between Graphite dark and light themes seamlessly.
- **LANDING-010 — Accessibility (WCAG 2.2 AA):** Semantic landmarks (`header`, `main`, `nav`, `footer`), single `h1`, proper heading hierarchy, keyboard-operable tabs/FAQ accordion/menus, and decorative SVG `aria-hidden="true"` paired with clear copy or `role="img"` + `aria-label`.
- **LANDING-011 — Motion restraint:** Honor `prefers-reduced-motion` via `MotionProvider` and subtle CSS transitions; never animate large layout bounds or ship distracting infinite visual noise.
- **LANDING-012 — Code showcase accuracy:** All SDK, React SDK, and CLI snippets must match actual exported package APIs and render via safe plain-text `CodeBlock` with copy feedback.
- **LANDING-013 — Honest release & link labeling:** Mark `v0.1.0-alpha.1` as prerelease (`not deployed`, `not published on npm`) and ensure every internal link resolves to a real route or section anchor.
- **LANDING-014 — SEO metadata safety:** Provide clean title, description, Open Graph, and Twitter tags in `apps/web/index.html` without unverified marketing claims or private route indexing.
- **LANDING-015 — Automated regression verification:** Maintain dedicated Vitest + `axe-core` tests covering interactive demo controls, FAQ keyboard toggling, architecture tabs, and navigation links.
