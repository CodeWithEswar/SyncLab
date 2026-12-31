# Loading Architecture

Defines SyncLab's loading hierarchy so navigation feels fast and never flickers.

1. **Cold HTML boot (`apps/web/index.html`):** Minimal inline SVG + theme-matched CSS (`#111113` dark / `#ffffff` light) preventing white flash before React mounts.
2. **Startup (`StartupLoader`):** Branded isometric assembling core shown only during cold lazy entry load; uses real stage text and indeterminate progress (zero fake percentages or artificial timers).
3. **Auth guard (`ProtectedRoute`):** Compact `SystemLoadingState` during session initialization or sign-out.
4. **Route transitions (`ApplicationShell`):** Sidebar, header, breadcrumbs, and status bar remain stationary while `<RouteSkeleton variant={...} />` fills `#main-content`.
5. **Background revalidation:** Valid cached TanStack Query data stays visible; show `RefreshIndicator` only for subtle non-blocking updates.
6. **Delayed indicators (`useDelayedLoading`):** Default `150ms` display delay prevents flashes on fast requests without delaying content.
