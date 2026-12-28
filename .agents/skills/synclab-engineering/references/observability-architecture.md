# Observability Command Center & Reliability Engineering Reference (`OBS-001`–`OBS-030`)

> Permanent governance for SyncLab metrics, OpenTelemetry-compatible tracing, structured logging, cardinality limits, histogram aggregation, component health, alert rules, and event-based SLO/error budgets.

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `OBS-001` | Every operational metric must originate from actual instrumentation. |
| `OBS-002` | Missing data must not be interpreted as zero. |
| `OBS-003` | Metrics must declare units and measurement boundaries. |
| `OBS-004` | Counters, gauges, and histograms must retain correct semantics. |
| `OBS-005` | Logical operations and transport attempts must remain distinct. |
| `OBS-006` | HTTP success must not imply successful domain execution. |
| `OBS-007` | Trace relationships must originate from recorded evidence. |
| `OBS-008` | Trace identifiers are not authorization credentials. |
| `OBS-009` | Telemetry must never expose authentication secrets. |
| `OBS-010` | High-cardinality identifiers must not become unrestricted metric labels. |
| `OBS-011` | Telemetry collection must remain resource-bounded. |
| `OBS-012` | Exporter failures must not corrupt business transactions. |
| `OBS-013` | Sampling limitations must remain visible. |
| `OBS-014` | Sampled traces must not be treated as complete traffic counts. |
| `OBS-015` | Percentiles must not be calculated by averaging percentiles. |
| `OBS-016` | Simulated time and real elapsed time must remain separate. |
| `OBS-017` | Health checks must not fabricate readiness. |
| `OBS-018` | Missing telemetry must not imply healthy infrastructure. |
| `OBS-019` | Browser connectivity hints must not imply server availability. |
| `OBS-020` | Alert evaluation must support missing and insufficient data. |
| `OBS-021` | Alert actions must not bypass synchronization policies. |
| `OBS-022` | Diagnostic retention must preserve required business evidence. |
| `OBS-023` | Telemetry must enforce tenant isolation. |
| `OBS-024` | Dashboards must display their observation windows. |
| `OBS-025` | Stale observations must be clearly identified. |
| `OBS-026` | Historical telemetry must remain distinguishable from live telemetry. |
| `OBS-027` | Instrumentation overhead must be measured. |
| `OBS-028` | No unrestricted external telemetry destinations. |
| `OBS-029` | No fabricated system health scores. |
| `OBS-030` | No unresolved P0 or P1 findings at phase completion. |

## Core Architectural Principles
- **Vendor-Independent First:** Built-in lightweight collector runs locally with zero paid monitoring dependencies; OpenTelemetry W3C `traceparent` compatibility is supported without forcing external collectors during development.
- **Exact Histogram Merging:** Aggregate percentiles strictly by merging compatible fixed-bucket histograms (`mergeHistograms`), never by averaging precomputed p95 values (`OBS-015`).
- **Honest Health & SLOs:** Zero denominators yield `insufficient_data`; stale component observations transition to `stale` rather than staying `healthy` indefinitely (`OBS-018`, `OBS-025`).
