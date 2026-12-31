# Public landing page review

2026-12-30 · Phase 40-R5 · SyncLab engineering and frontend review

## Implementation plan

Apply DESIGN.md and the public landing checklists to the current work in apps/web. Align the hero, workflow, SDK, illustrated features, evidence, examples and footer with the visual rhythm of [Expo](https://expo.dev/). Keep the original mark and local artwork. Reuse the UI package, route registry, auth context, core inventory model and existing code examples. No API, storage, dependency, deployment or architectural changes.

Preserve keyboard and reduced-motion behavior, the prerelease notice, local demo boundaries and offline access. Check narrow screens, short laptops, wide screens, themes, navigation, accessible names, tab overflow and the 220 kB compressed entry budget. Exercise the landing tests, build, lint, types, formatting and repository gates.

## Section review

I inspected the open [Expo home page](https://expo.dev/) from navigation through the footer and compared it with the local root route. At 1440 × 900 the original SyncLab workflow heading began at y=1046, compared with y=808 on Expo. The revised SyncLab heading sits at about y=777. These are browser observations at one viewport, not fixed layout requirements.

| Reference section                        | SyncLab implementation                                                                                                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sticky navigation and account actions    | Compact sticky header, grouped menus, Docs, GitHub, theme and session-aware actions. Phone navigation uses the existing sheet.                                                          |
| Hero, announcement and app rail          | Two-line tagline, two actions, a tour link, an orbiting sync illustration and a strip of actual project technologies. On phones the artwork comes first.                                |
| Workflow accordion                       | The five existing stages drive distinct scenes for assembly, isolation, transfer, recovery and verification.                                                                            |
| SDK, integration, API and language tiles | Asymmetric four-link layout for the SDK, React, CLI and storage protocol. All links resolve locally.                                                                                    |
| Infrastructure introduction              | Centered lab title, five studio shortcuts and a playground action.                                                                                                                      |
| Paired build and update cards            | A record slides into SQLite. Several deliveries collapse into one receipt.                                                                                                              |
| Full-width simulator                     | The seven-step inventory walkthrough and duplicate-delivery experiment run locally through the existing core models.                                                                    |
| Launch and monitoring pair               | Original scenes illustrate conflict resolution, merging, network faults and replay.                                                                                                     |
| Full-width workflow example              | SDK, React, CLI and diff tabs with the shared code viewer. The architecture explorer keeps the pipeline and supporting material available in disclosures.                               |
| Adoption figures                         | Project inventory including the root workspace, migration coverage and [Phase 37 SQLite measurements](./phase-37-performance-engineering.md). These are historical engineering results. |
| Community and testimonials               | Four application examples with links to try them, followed by the FAQ.                                                                                                                  |
| Closing action and trust strip           | Launch SyncLab, followed by five capabilities. No implied certification or endorsement.                                                                                                 |
| Directory, subscription and legal area   | Four route groups, prerelease information and GitHub. No subscription or marketing data collection.                                                                                     |

## Findings and design compliance

| ID  | Severity | Evidence and impact                                                                                                        | Change and verification                                                                                                                                |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| LP1 | P2       | The original storage drawing clipped text at its right edge.                                                               | Replaced the small labels and line work with a storage illustration and visible explanatory copy in StudioShowcase. Checked desktop and phone layouts. |
| LP2 | P3       | During resizing the hero wrapped to three lines at 1024 and 1280 px. The button group overran its column by 24 px at 1024. | Adjusted type and action padding in EditorialHero. Checked the two-line title and content bounds again.                                                |
| LP3 | P3       | The old minimum viewport height separated the technology rail from the workflow.                                           | The hero now follows the size of the artwork. Measured the resulting workflow position above.                                                          |
| LP4 | P3       | Repeated SVG marks shared paint IDs.                                                                                       | TechnologyMarks generates instance-specific IDs for the three marks that use gradients.                                                                |

No P0 or P1 findings in the public-page review. One P2 and three P3 findings resolved. This review covers the landing presentation and local interactions.

The landing route keeps native scrolling, shared theme, Inter, JetBrains Mono, Hugeicons, original SyncLab mark and Shiki. Page panels use the existing 24 px showcase radius and smaller cards use 12 px. The sky wash is restricted to the light hero. SVG material colors are illustration fills. The requested motion revision replaces the wire network with packet orbits, a stable matte stack and a moving transfer indicator. Animated studio drawings have individual pause controls and stop offscreen. Reduced-motion CSS keeps static compositions. No new graphics runtime or network asset requests were introduced.

## Verification

- **PASS** Browser checks at widths 320, 390, 640, 768, 1024, 1280, 1366, 1440 and 2560 px. Checked light and dark rendering, mobile menu dismissal, all five stages, and independent pause and resume. Width checks found no page-level horizontal overflow. These are sampled checks, not a screen-reader or full WCAG certification.
- **PASS** Local landing tests using `pnpm --filter @synclab/web exec vitest run src/__tests__/landing-page.test.tsx --maxWorkers=1`. All 11 passed, including axe-core semantics. jsdom omits visual contrast testing. The test imports the real lazy route before rendering so transformation time is separate from the existing UI deadline. Production routing stays lazy.
- **NOT APPLICABLE** Schema migrations, dependency changes, external CI and deployment. No live service was modified.

- **PASS** `pnpm install --frozen-lockfile --lockfile-only --offline --ignore-scripts` validated 16 workspace projects. This verifies lockfile consistency without reinstalling dependencies.
- **PASS** `pnpm typecheck` and `pnpm lint` completed 27 tasks each. The web package has ten Fast Refresh warnings outside the landing files, with zero errors.
- **PASS** `pnpm build` completed 15 tasks. The separate landing JavaScript bundle is 30.46 kB compressed in Vite. Rollup removed unrecognized pure annotations from Zod.
- **PASS** `pnpm check:gates` verified package boundaries, documentation, security and bundle budgets. The entry measured 103.70 kB compressed against the 220 kB budget in the repository checker.
- **PASS** `git diff --check -- apps/web/src/__tests__/landing-page.test.tsx apps/web/src/features/landing` found no whitespace errors. Windows reported line-ending conversion notices.

- **FAIL** `pnpm test --concurrency=1` completed 26 of 27 tasks. Nine web tests timed out waiting for lazy route headings in the original run. The landing route test now imports its component during test setup while retaining the original assertions.
- **FAIL** `pnpm --filter @synclab/web exec vitest run --maxWorkers=2` passed 61 of 62 tests including all nine previous failures. Queue Studio timed out waiting for its heading.
- **PASS** `pnpm --filter @synclab/web exec vitest run src/__tests__/queue-studio.test.tsx --maxWorkers=1` passed both Queue Studio tests unchanged.
- **PASS** `pnpm format:check` checked repository formatting.

## Verdict

**PASS** for the landing design and focused component checks. **FAIL** for a single clean combined test run. Every web test passed across the reruns. Route loading under concurrent test load remains a P3 test reliability issue. No release or phase sign-off is implied.

## Follow-up review for the remaining sections

The follow-up adds two local interactions and revises the sections around them. The changes stay within the web presentation layer and the shared UI tab label. No changes to the engine, persistent state, authentication, transport or dependencies.

- **Offline checklist** between the studio pairs. Toggle items on the phone, reconnect and compare the laptop. A short horizontal transfer plays when changes cross the connection. The checklist is an illustrative in-memory preview. Reloading clears it.
- **SQLite comparison** before the repository metrics. Writes and reads share a 25 ms scale. The historical timings come from the [Phase 37 microbenchmarks](./phase-37-performance-engineering.md). They exclude application-level validation and do not measure the visitor’s hardware.
- **Developer tools, inventory and architecture.** Tool tiles react to focus and hover. The inventory bars reflect the existing core walkthrough and retry model. The code viewer wraps and can expand. Architecture tabs reveal the selected layer and keep the extended technical details accessible.
- **Examples and closing.** Four original illustrations show scanning, task alignment, paired ledger entries and writing. Keyboard focus and pointer hover activate the drawings. Touch browsers with view timeline support use scroll progress. Reduced motion preserves each static illustration. The FAQ links to the docs and the capability strip shows its supporting text.
- **P3 resolved.** The shared TabsList dropped its accessible name. Forwarding the optional aria-label prop exposes both named tab lists to assistive technologies. Regression checks cover the labels, offline edits, reconnection, online changes and workload switching.

### Follow-up verification

- **PASS** Browser checks at 320, 390, 640, 768, 1024, 1280 and 1366 px. Both themes were sampled. Checked offline and online checklist edits, reconnect, read timings, inventory progression, architecture selection, accessible tab names and wrapped code after reload. No page-level horizontal overflow observed. Physical touch devices and screen readers were not tested.
- **FAIL** The first focused landing run passed 12 of 13 tests. The web test runner started before the shared UI rebuild finished. The missing tab list label failed the new regression assertion.
- **PASS** After the UI rebuild, `pnpm --filter @synclab/web exec vitest run src/__tests__/landing-page.test.tsx --maxWorkers=1` passed 13 of 13 tests including axe-core semantic checks. No assertions changed between runs.
- **PASS** `pnpm --filter @synclab/ui exec vitest run --maxWorkers=1` passed 20 of 20 tests in two files.
- **PASS** `pnpm typecheck` and `pnpm lint` each passed 27 of 27 tasks. Lint reported five UI warnings and ten web warnings, zero errors.
- **PASS** `pnpm build` finished 15 of 15 tasks. Vite reported 33.01 kB compressed JavaScript and 4.29 kB compressed CSS for the landing route.
- **PASS** `pnpm check:gates` passed. Compressed initial entry measured 103.69 kB against the 220 kB budget.
- **PASS** `pnpm format:check` reported all files matched Prettier style. `git diff --check -- apps/web/src/features/landing apps/web/src/__tests__/landing-page.test.tsx packages/ui/src/components/navigation/index.tsx` reported line-ending notices only.
- **NOT APPLICABLE** Dependency, schema, transport and deployment changes. The follow-up targets the web and shared UI components. The earlier combined-suite result above remains separate.

No open P0, P1 or P2 findings in the follow-up scope.
