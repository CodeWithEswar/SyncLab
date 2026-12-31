# Loading Performance Audit Checklist

- [ ] Initial HTML boot fallback avoids white flash without inline scripts.
- [ ] Ordinary route navigation preserves `ApplicationShell` and displays `RouteSkeleton` (`STATE-003`).
- [ ] No artificial minimum loading timers exist (`STATE-004`).
- [ ] No fake progress percentages are displayed (`STATE-016`).
- [ ] Cached authorized query content stays visible during background revalidation (`STATE-005`).
- [ ] Non-critical loading indicators use `useDelayedLoading` where appropriate.
- [ ] Heavy studios (Monaco, React Flow, SQLite worker) are not loaded on error/404 pages.
