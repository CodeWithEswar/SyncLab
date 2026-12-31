# Error Boundary Architecture

SyncLab enforces scoped failure containment:

1. **`RootErrorBoundary` (`apps/web/src/components/ErrorBoundary.tsx`):** Zero dependency on `@synclab/ui` so it renders even if shared UI modules fail to load (`STATE-014`).
2. **`RouteErrorPage` (`apps/web/src/routes/error/RouteErrorPage.tsx`):** Attached inside `ApplicationShell` so route crashes preserve navigation, breadcrumbs, and status bar whenever safe. Classifies chunk/module import failures separately from render errors and hides raw stack traces and paths in production.
3. **`PanelErrorBoundary` (`apps/web/src/components/PanelErrorBoundary.tsx`):** Isolates individual studio/widget crashes using `SystemErrorState` with `scope="panel"`.
4. **Operational errors:** Handled through typed API errors, `OfflineState`, `UnavailableState`, `RecoveryState`, and `ErrorDetails` rather than thrown render exceptions.
