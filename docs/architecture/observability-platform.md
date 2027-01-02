# Observability Command Center Architecture

Phase 29 layers vendor-independent, OpenTelemetry-compatible metrics, streaming statistics, health freshness, declarative alerts, and event-based SLOs onto SyncLab — **zero competing sync/queue/retry/recorder engines** and **zero mandatory paid cloud monitoring stacks**.

## Module Ownership

- **`@synclab/algorithms/src/statistics/metrics.ts`:** `WelfordAccumulator`, `FixedHistogram`, `mergeHistograms`, `estimateHistogramPercentile`, and `parseW3CTraceParent`.
- **`@synclab/core/src/observability/engine.ts`:** `METRIC_REGISTRY` (including `synclab.api.requests`, `synclab.api.request.duration`, and `synclab.realtime.events`), `APPROVED_METRIC_ATTRIBUTES`, series-capped `BoundedMetricCollector` with `snapshot()`, `evaluateComponentHealth`, `evaluateEventBasedSlo`, and `evaluateAlertRule`.
- **`apps/api/src/app.ts` & `apps/api/src/modules/observability/routes.ts`:** Non-blocking `onResponse` route-template instrumentation feeding a process-local `BoundedMetricCollector`, plus authenticated, RBAC-guarded, 404-concealed endpoints (`/observability/metrics`, `/health`, `/objectives/evaluate`, `/alerts/evaluate`).
- **`apps/web/src/lib/observability/client-telemetry.ts`:** Client-local `BoundedMetricCollector` and non-destructive `navigator.storage` / OPFS capability probe.
- **`apps/web/src/features/observability/`:** Overview-first dashboard (`/observability` & `/w/:workspaceSlug/p/:projectSlug/observability`) with real `/status/public` + `/ready` + Realtime store integration, Recharts latency trend (`EmptyState` when unobserved), searchable `DataTable` Metric Explorer, connected Services matrix with detail Sheet, declarative Alerts lifecycle, Telemetry Settings Sheet, and an isolated **SLO Error Budget Simulator** Sheet.
