# Error Recovery Audit Checklist

- [ ] `RootErrorBoundary` has zero runtime dependency on `@synclab/ui` (`STATE-014`).
- [ ] Route errors preserve `ApplicationShell` when safe and classify chunk/module failures.
- [ ] Technical diagnostics use `ErrorDetails` and strip stack traces, paths, and secrets in production (`STATE-008`).
- [ ] Recovery buttons execute real retry, navigation, reconnect, or reload behavior (`STATE-009`).
- [ ] Storage recovery states never delete local databases or discard pending operations (`STATE-010`).
- [ ] `check:exports` passes across all workspace packages and apps (`STATE-015`).
- [ ] Regression tests verify 404, 403, route error, panel boundary, and root boundary (`STATE-020`).
