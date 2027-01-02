# Help Center readability review

Local web update, 2027-01-02. Reviewed against AGENTS.md and DESIGN.md with the SyncLab engineering and design system skills.

## How to use Help

Open Help from the sidebar and search for a topic or error code. Choose **Understanding SyncLab** in Popular guides or open `/help?article=understanding-synclab`. The guide follows an offline edit from a phone to a laptop, explains which mode to use and defines the four main terms. **Open overview** and **View workspaces** go directly to the relevant screens. Use the book for Documentation and the activity icon for System status.

Choose a section under **On this page** on desktop. On narrow screens, use the list button next to System status. The selected section is reflected in the URL. Choose the category to find other guides or **Help Center** to return to the home page. The Mutations and Queues Help buttons open a menu of related articles, troubleshooting and shortcuts.

## Implementation and audit

- Help remains in the application shell. HelpPage and HelpArticleView reuse shared buttons, tabs, menus and the compact table of contents. Only the Help reader opts into the inline placement. ContextualHelpButton uses the current workspace and project query values for guide links. Documentation, system status and development destinations omit this context.
- Updated the core and engineering article registries, topic descriptions, section types and help search. Definitions are searchable. The Help registry test checks published documentation destinations. The shell navigation test now checks the Help Center heading, search field and breadcrumb. The unrelated Overview test is unchanged.
- **P2 resolved.** Old documentation paths could leave readers on an unknown article. Help now uses registered documentation URLs.
- **P3 resolved.** At 768 px with the workspace sidebar expanded the navigation could overflow. The toolbar and layout now respond to available content width. The tab list fits two rows on phones.
- **P3 resolved.** Long lines, repeated headings and hidden actions made it difficult to scan guides. The reader uses one main heading, a bounded text column, readable steps, wrapping controls and visible destinations. Article status stays visible when it conveys a restriction or reference type.
- No new package, server contract, data store or authoritative domain event. No notification policy changes or new async mutations. Existing local recent-guide history is unchanged.

## Verification

The targeted test command was `pnpm --filter @synclab/web exec vitest run src/__tests__/help-center.test.tsx src/__tests__/floating-mobile-toc.test.tsx src/__tests__/app.test.tsx -t 'Help Center|Settings and Help|FloatingMobileToc' --maxWorkers 1`.

| Local gate                                           | Result         | Evidence                                                                                                                                                                                                                                                        |
| ---------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Help, sidebar navigation and table of contents tests | PASS           | Eight selected tests including keyboard and axe checks. Other shell tests were outside the filter.                                                                                                                                                              |
| Responsive behavior                                  | PASS           | Local Chromium using the existing Playwright capture tools. The guide was checked in both themes at 320, 360, 390, 430, 640, 768, 1024, 1280, 1440, 1920 and 2560 px. The Help home page and tabs were checked at five widths. No measured horizontal overflow. |
| Navigation                                           | PASS           | Mobile and desktop section jumps, context links, return to Help, related links menu and Mutations help popover.                                                                                                                                                 |
| Web types                                            | PASS           | `pnpm --filter @synclab/web typecheck`                                                                                                                                                                                                                          |
| Scoped style checks                                  | PASS           | Web ESLint, Prettier and git diff checks on edited files                                                                                                                                                                                                        |
| Production build                                     | PASS           | `pnpm build` with Rollup dependency annotation and chunk size warnings                                                                                                                                                                                          |
| Data migration, dependency installation, remote CI   | NOT APPLICABLE | No schema, dependency or deployment work                                                                                                                                                                                                                        |

No P0 or P1 finding in the affected UI. The scope is limited to Help. The previous repository-wide test, lint and formatting failures outside Help were not re-evaluated in full. Automated axe checks omit visual contrast in jsdom. Physical screen reader and cross-browser verification remain open. No next phase started.

## Full Help Center content update

The follow-up expanded all 37 articles across eight categories into 151 sections. The home page, shortcuts, videos, glossary, FAQs and release notes now explain how to use their content. The glossary has 28 definitions. Each of the 15 FAQ answers links to a guide. Search includes shortcut combinations, examples and callouts.

Open /help?article=studio-playground to review the network walkthrough. The guide explains device isolation and recovery, the difference between public health and project activity, restricted console targets and 12 keyboard actions. On mobile the article toolbar stays visible while reading. The existing guide IDs, categories, navigation and recent history continue to use the Help registry.

### Follow-up audit

- **P3 resolved.** The original replay example described outgoing idempotency but only exercised incoming sequence handling. The guide now walks through both experiments separately. Synchronization guidance distinguishes the standalone simulation from live project actions. Data Foundation now starts from Workspaces.
- **P3 resolved.** The Network Playground had one paragraph combining shortcuts and console restrictions. The reader now uses the shared Kbd component, ordered procedures, short definitions, warnings and section anchors.
- **PASS** for the production build with 15 successful tasks. Scoped ESLint and git whitespace checks passed. No new runtime dependency or notification event was introduced.
- **PASS** for all nine tests in the Help Center and floating table of contents suites run with one Vitest worker. The new checks cover section IDs, search and keyboard reference rendering. Chromium opened every article in dark mode at 320 px and light mode at 1440 px. No page exceptions or measured horizontal overflow occurred. The browser check exercised the keyboard reference jump in both layouts. It did not execute each documented project action.
- **FAIL** for the follow-up web type check. The only diagnostics came from NetworkConditionsStudioPage.tsx, where the probe reads message on a success result and injectedDelayMs on a failure result. That separate studio was left unchanged. Repository-wide acceptance remains open.
