# SyncLab — Public Landing Page Audit Checklist

- [ ] Landing route renders outside `ApplicationShell` with normal document scrolling (`min-h-screen`, `overflow-x-clip`).
- [ ] All illustrations are original theme-aware local SVGs with zero hotlinked third-party images or fake screenshots.
- [ ] Every metric, package count, RLS count, and benchmark claim matches verified repository output (zero fabricated stars, users, testimonials, or uptime).
- [ ] Interactive demo reuses `@synclab/core` (`RECRUITER_DEMO_STEPS`, `simulateDuplicateDeliveryInventory`) and clearly labels local educational simulation scope.
- [ ] Public header uses `DropdownMenu` (`modal={false}`) and accessible mobile `Sheet` drawer; theme toggle works in dark and light Graphite themes.
- [ ] FAQ accordion and architecture explorer are keyboard-operable with proper ARIA states.
- [ ] Code showcase uses `@synclab/ui` `CodeBlock` with verified `@synclab/sdk`, `@synclab/react`, and `@synclab/cli` APIs.
- [ ] Landing route is lazy-loaded and entry bundle stays under `220 kB` gzipped.
- [ ] `apps/web/index.html` carries honest Open Graph / Twitter metadata.
- [ ] `landing-page.test.tsx`, `axe-core`, build, typecheck, lint, `check:gates`, and `format:check` pass.
