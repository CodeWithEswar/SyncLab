# Observability & Reliability Audit Checklist

- [ ] Metric registry declares unit, instrument type, bounded attributes, and owner (`OBS-003`, `OBS-004`).
- [ ] High-cardinality labels (`operation_id`, `record_id`, `trace_id`, `email`, `raw_url`) rejected (`OBS-010`).
- [ ] Percentiles computed from merged histograms, never averaged percentiles (`OBS-015`).
- [ ] Missing data produces `insufficient_data` or `no-data`, never fabricated zero (`OBS-002`, `OBS-020`).
- [ ] Stale health observations transition to `stale` past freshness TTL (`OBS-018`, `OBS-025`).
- [ ] W3C `traceparent` validated and never treated as an authorization credential (`OBS-008`).
- [ ] Telemetry buffers are bounded and exporter failures cannot fail business transactions (`OBS-011`, `OBS-012`).
- [ ] Declarative alert rules prohibit `eval`/`Function` and keep `acknowledged` distinct from `resolved`.
- [ ] SLO error budget exposes exact consumption including exhausted budgets (no silent clamping).
- [ ] Zero unresolved P0 or P1 findings (`OBS-030`).
