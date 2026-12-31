# SyncLab — Public Navigation Design Governance (`NAV-001`–`NAV-006`)

Standards for SyncLab's public header, grouped editorial dropdowns, and mobile sheet navigation.

## Core Rules

- **NAV-001:** Derive public navigation destinations from a centralized typed configuration tied to actual routes in `apps/web/src/app/registry/routes.ts`. Never duplicate route truth or link to unimplemented pages.
- **NAV-002:** Use consistent, semantically matched Hugeicons (`16–20px` feature icons, `14px` chevrons/external arrows) from `@synclab/ui`. Reserve the official GitHub mark for GitHub links and keep decorative icons `aria-hidden="true"`.
- **NAV-003:** Dropdowns must support keyboard navigation, Escape dismissal, outside-click dismissal, focus restoration, and stay within the viewport.
- **NAV-004:** Keep dropdown menus non-modal (`modal={false}`) to prevent body scroll-lock layout shifts (`SCROLL-003`).
- **NAV-005:** Render authentication-aware header actions using `useAuth()`: hide sign-in controls while session status is `'initializing'`; show **Sign in** + **Launch app** when unauthenticated and **Open workspace** + account menu when authenticated.
- **NAV-006:** Never fabricate GitHub stars, download counts, customer logos, or production uptime indicators. Show the GitHub icon and link without invented metrics when live stats are unavailable.
