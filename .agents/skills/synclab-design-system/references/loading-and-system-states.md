# Loading and System States

Reuse `@synclab/ui` system-state components (`packages/ui/src/components/system-states/`):

- **Startup:** Branded `StartupLoader` SVG boot animation.
- **Route Navigation:** Persistent `ApplicationShell` with `RouteSkeleton` content area (never fullscreen reload flicker).
- **Background Refetch:** Compact `RefreshIndicator` preserving authorized cached content.
- **Action Pending:** Button-level `loading` spinner preserving button dimensions and preventing duplicate submissions.
- **States:** `404`, `403`, server error, offline, empty, no results, session expiry, storage recovery, maintenance, unavailable — each with honest copy, collapsed sanitized technical details, and real recovery actions.
- **Alerts:** Responsive inline `flex-wrap` layout placing short actions (like **Dismiss**) on the right at standard widths and wrapping cleanly on narrow screens.
