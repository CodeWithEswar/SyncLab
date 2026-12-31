# Dashboard & Engineering Studio Design

- Full-width adaptive workspace inside `ApplicationShell` (never capped at `1200px`).
- Prefer crisp hairline panels and compact controls over marketing-scale `96px` vertical spacing.
- Use `tabular-nums` for every count, latency, timestamp, and ledger amount.
- Pair every status color with an explicit text label (e.g., `Connected`, `Pending`, `Conflict`, `Offline`).
- Keep empty, loading, error, and degraded/unreachable API states honest and actionable.
- Avoid excessive nested cards (`UI-025`); group related telemetry inside structured rows or tabs.
