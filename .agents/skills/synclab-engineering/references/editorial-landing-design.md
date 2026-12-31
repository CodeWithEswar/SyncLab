# SyncLab — Editorial Landing Design Governance (`HERO-001`–`HERO-009`)

Standards for SyncLab's monochrome, Expo & Vercel-inspired editorial landing page.

## Core Rules

- **HERO-001:** Preserve the original SyncLab geometric logo (`SyncLabMark` / `SyncLabLogo`) across the landing hero, header, sign-in, sidebar, and favicon. Never replace it with a generic placeholder or competitor motif.
- **HERO-002:** Use meaningful technical graphics (radial replica convergence network, connection/partition/recovery/convergence states) instead of decorative particles, stock photos, or fake dashboards.
- **HERO-003:** Prefer open editorial layouts, whitespace, hairline borders, and strong typographic hierarchy over wrapping every section in bordered cards.
- **HERO-004:** Preserve native vertical document scrolling on the public landing page (outside `ApplicationShell`).
- **HERO-005:** Use deterministic CSS Grid compositions (`30% / 40% / 30%` desktop, adaptive tablet, clean single-column mobile) rather than fragile absolute positioning or shrinking the desktop hero.
- **HERO-006:** Prevent hero graphics from overlapping headlines, descriptions, or CTAs across viewports from `320px` through `2560px` and short laptop heights.
- **HERO-007:** Respect `prefers-reduced-motion` and application reduced-motion settings with a polished static fallback and no continuous animation loop.
- **HERO-008:** Bound animation complexity — prefer optimized SVG over WebGL/Three.js, keep geometry lightweight, and pause animations when off-screen or when the document is hidden.
- **HERO-009:** Generate network geometry deterministically from a fixed seed so server/client renders stay identical with zero layout shift (reserved aspect/dimensions).
