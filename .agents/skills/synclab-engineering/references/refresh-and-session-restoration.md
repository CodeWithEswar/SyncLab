# Refresh & Session Restoration

- **Theme restoration:** `apps/web/public/theme-init.js` synchronously resolves `synclab-theme` (`dark`, `light`, `system`) before stylesheets and React load, preventing flashes.
- **Route preservation:** Browser refresh preserves the current pathname/search and never redirects unconditionally to `/overview`.
- **Recovery scope separation:**
  - Data refresh: TanStack Query refetch (`RefreshIndicator`).
  - Route retry: `navigate(0)` or boundary reset.
  - Chunk/module mismatch: `window.location.reload()` only when dynamic module loading fails.
  - Session expiry: `RecoveryState` (`variant="session-expired"`) preserving safe `returnTo` destination and local pending data.
- **Cache isolation:** `ApplicationRoot` clears TanStack Query cache on identity changes (`MT-007`).
