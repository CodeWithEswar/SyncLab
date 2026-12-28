# ADR-0094: Allowlisted Metric Cardinality & Optional External OTel Collectors

- **Status:** Accepted (Phase 29)
- **Date:** 2026-12-28

## Context

Unbounded metric labels (`operation_id`, `record_id`, `trace_id`, `email`) exhaust memory and cause cardinality explosions. Requiring paid cloud monitoring stacks would block local development.

## Decision

1. Restrict metric labels inside `BoundedMetricCollector` strictly to `APPROVED_METRIC_ATTRIBUTES`, counting rejected dimensions transparently (`OBS-010`).
2. Keep the built-in collector self-contained with zero paid dependencies; external OpenTelemetry Collectors report `not-configured` until explicitly enabled (`OBS-017`).

## Consequences

Memory remains bounded under adversarial high-cardinality attributes and SyncLab runs locally with zero external monitoring costs.
