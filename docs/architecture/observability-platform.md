# Observability Command Center Architecture

Phase 29 layers vendor-independent, OpenTelemetry-compatible metrics, streaming statistics, health freshness, declarative alerts, and event-based SLOs onto SyncLab — **zero competing sync/queue/retry/recorder engines** and **zero mandatory paid cloud monitoring stacks**.

## Module Ownership

- **`@synclab/algorithms/src/statistics/metrics.ts`:** `WelfordAccumulator`, `FixedHistogram`, `mergeHistograms`, `estimateHistogramPercentile`, and `parseW3CTraceParent`.
- **`@synclab/core/src/observability/engine.ts`:** `METRIC_REGISTRY`, `APPROVED_METRIC_ATTRIBUTES`, `BoundedMetricCollector`, `evaluateComponentHealth`, `evaluateEventBasedSlo`, and `evaluateAlertRule`.
- **`apps/api/src/modules/observability/routes.ts`:** Authenticated, RBAC-guarded, 404-concealed endpoints (`/observability/metrics`, `/health`, `/objectives/evaluate`, `/alerts/evaluate`).
- **`apps/web/src/features/observability/ObservabilityPage.tsx`:** `/observability` & `/w/:workspaceSlug/p/:projectSlug/observability` featuring the **Service-Level Objective & Error Budget Calculator**, Metric Registry, Component Health Matrix, and Declarative Alert Lifecycle.
