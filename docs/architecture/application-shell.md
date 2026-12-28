# SyncLab Application Shell Architecture (Phase 03)

## Overview

`apps/web` hosts a persistent developer workspace shell built on top of `@synclab/ui` (Graphite tokens, Radix UI primitives, Hugeicons, Geist variable fonts, Framer Motion).

## Structure

- `src/app/App.tsx` — Root provider tree (`ThemeProvider` → `MotionProvider` → `TooltipProvider` → `ToastProvider` → `ErrorBoundary` → `RouterProvider`). `QueryProvider` is intentionally deferred until remote API data caching is needed.
- `src/app/router/createAppRouter.tsx` — React Router v7 nested layout routing with lazy-loaded route chunks, `RouteErrorPage`, and dev-only `/dev/design-system`.
- `src/app/registry/routes.ts` — Centralized route and navigation registry separating `available` vs `planned` modules.
- `src/app/registry/commands.ts` — Typed command registry executing only explicitly registered trusted actions.
- `src/app/registry/shortcuts.ts` — Keyboard shortcut metadata (`Ctrl/Cmd+K`, `Ctrl/Cmd+B`, `Esc`, arrow keys).
- `src/stores/preferences-store.ts` — Versioned, Zod-validated Zustand store persisting non-sensitive UI preferences only.
- `src/layouts/application-shell/ApplicationShell.tsx` — Persistent `Sidebar`, compact header, dynamic `Breadcrumb`, skip link, `<main id="main-content">`, `ApplicationStatusBar`, `CommandPalette`, and mobile `Sheet` navigation.
- `src/layouts/page-layout/PageLayout.tsx` — Reusable `PageLayout`, `PageHeader`, `PageSection`, `ContentGrid`, `ContentPanel`.
- `src/layouts/workspace-layout/WorkspaceLayout.tsx` — Reusable resizable split-pane studio container (`ResizablePanelGroup` on desktop, `Sheet` inspector on mobile).
- `src/hooks/useApiHealth.ts` — Cancellable `AbortController` probe against `GET /health` (mount + manual refresh; no aggressive polling).
- `src/hooks/useKeyboardShortcuts.ts` — Single cleaned-up global shortcut listener that ignores editable inputs.

## State Ownership

| Concern                                                                                     | Authoritative Owner                       |
| :------------------------------------------------------------------------------------------ | :---------------------------------------- |
| Current route, params, history                                                              | React Router v7                           |
| Theme (`dark` / `light` / `system`)                                                         | `ThemeProvider` (`@synclab/ui`)           |
| Sidebar collapsed, inspector open, reduced-motion override, recent routes, layout reset key | `usePreferencesStore` (Zustand)           |
| API liveness check                                                                          | `useApiHealth` hook (cancellable `fetch`) |
| Transient overlay / query / toast UI                                                        | Local component state / `ToastProvider`   |

## Security Notes

- Client-side route visibility is **never** treated as authorization (auth arrives in Phase 04).
- `CommandPalette` only runs registered in-memory callbacks and guards against concurrent duplicate execution.
- `preferences-store` validates persisted JSON with Zod and never stores tokens or sensitive data.
