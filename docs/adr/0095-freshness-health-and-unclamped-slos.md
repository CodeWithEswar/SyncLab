# ADR-0095: Honest Freshness Health, No-Data Alerts & Unclamped SLO Budgets

- **Status:** Accepted (Phase 29)
- **Date:** 2026-12-28

## Context

Silent telemetry failures can leave dashboards showing stale `healthy` indicators or resolving active alerts during outages, and clamping remaining error budgets at zero hides severity.

## Decision

1. `evaluateComponentHealth()` transitions expired observations to `stale` and unconfigured dependencies to `not-configured` (`OBS-018`, `OBS-025`).
2. `evaluateAlertRule()` returns `no-data` for missing samples and never resolves a previously firing or acknowledged alert on missing data (`OBS-020`).
3. `evaluateEventBasedSlo()` returns `insufficient_data` for zero denominators and exposes negative remaining budgets un-clamped.

## Consequences

Operators always see real reliability status without fabricated zeroes or misleading green indicators.
