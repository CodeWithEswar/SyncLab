# SyncLab — Protected Routing & Scrollbar Stability Governance (`AUTH-ROUTE-001`–`010`, `SCROLL-001`–`010`)

## Protected Routing Rules (`AUTH-ROUTE`)

- **AUTH-ROUTE-001:** Every route in `apps/web/src/app/registry/routes.ts` declares an explicit `RouteAccess` policy (`public`, `guest-or-authenticated`, `authenticated`, `workspace-member`, `permission-restricted`).
- **AUTH-ROUTE-002:** Protected routes wait for session initialization (`status === 'initializing'`) before redirecting.
- **AUTH-ROUTE-003:** Unauthenticated navigation to protected routes redirects to `/auth/sign-in` with a validated `returnTo` query parameter.
- **AUTH-ROUTE-004:** Only validated internal paths (via `sanitizeReturnPath`) are preserved for post-login navigation — never open redirects.
- **AUTH-ROUTE-005:** Authentication (who you are) and authorization (what you can access) remain strictly separated (`401` vs `403` / `AccessDeniedPage`).
- **AUTH-ROUTE-006:** Backend enforcement (Fastify middleware + PostgreSQL RLS) is mandatory; frontend guards are UX only.
- **AUTH-ROUTE-007:** Never flash protected content before session restoration completes.
- **AUTH-ROUTE-008:** Preserve durable local pending SQLite operations during session expiration or sign-out isolation.
- **AUTH-ROUTE-009:** Use one authoritative `AuthProvider` across the entire application.
- **AUTH-ROUTE-010:** Prevent redirect loops (e.g., `GuestOnlyRoute` redirecting authenticated users away from `/auth/sign-in`) and duplicate OAuth calls.

## Scrollbar & Overlay Stability Rules (`SCROLL`)

- **SCROLL-001:** Application shell uses independent content scrolling (`<main>` and `<SidebarContent>`).
- **SCROLL-002:** Use centralized theme-aware Graphite scrollbar tokens (`packages/ui/src/styles/scrollbars.css`).
- **SCROLL-003:** Opening/closing ordinary `DropdownMenu` or `Popover` overlays must not shift shell width or position.
- **SCROLL-004:** Never add blanket `body[data-scroll-locked] { overflow: visible !important }` hacks that break modal accessibility.
- **SCROLL-005:** Preserve full modal focus trapping, backdrop scrims, and Escape dismissal on `Dialog`, `AlertDialog`, and `Sheet`.
- **SCROLL-006:** Long dropdown menus scroll internally within bounded available viewport height.
- **SCROLL-007:** Avoid `w-screen` / `100vw` inside the application shell container hierarchy.
- **SCROLL-008:** Verify nested overlays (`Select`/`DropdownMenu` inside `Dialog`/`Sheet`) leave no stale scroll locks.
- **SCROLL-009:** Preserve native mobile touch scrolling and `forced-colors` OS accessibility.
- **SCROLL-010:** Every auth guard and overlay fix requires automated regression tests.
