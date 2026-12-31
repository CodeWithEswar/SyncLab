# Frontend Performance

- Route-level code splitting for studios, docs, and heavy technical pages.
- Lazy-load Monaco Editor, Shiki grammars, and large chart modules.
- Use selective Zustand / `useSyncExternalStore` subscriptions and bounded caches.
- Virtualize large tables and log/operation lists.
- Clean up event listeners, timers, `matchMedia` listeners, and animation frames on unmount.
- Prefer CSS animations (`transform`/`opacity`) over layout-thrashing JavaScript animations.
- Measure bundle/render impacts honestly before claiming improvements.
