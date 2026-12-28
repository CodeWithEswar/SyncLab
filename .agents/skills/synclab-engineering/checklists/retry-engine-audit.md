# Retry Engine, Circuit Breaker & Resilience Audit Checklist

Use whenever modifying retry scheduling, backoff/jitter, circuit breakers, retry budgets, connectivity recovery, or dead-letter workflows (`RET-001`–`RET-030`).

- [ ] Retries preserve original `operationId` and SHA-256 fingerprint (`RET-001`, `RET-002`).
- [ ] Exponential backoff caps safely and guards against numeric overflow (`RET-009`).
- [ ] Default policy applies jitter (`full`) with injectable PRNG for deterministic tests (`RET-010`).
- [ ] `Retry-After` header parses seconds and HTTP-date safely and clamps excessive delays (`RET-019`).
- [ ] Offline waiting never consumes network-attempt budgets (`RET-018`).
- [ ] Validation, auth, authz, and conflict failures never trip service circuit breakers (`RET-006`–`008`, `RET-015`).
- [ ] Half-open circuit probe count is strictly bounded (`RET-016`).
- [ ] Unknown outcomes route to idempotency reconciliation rather than blind re-execution (`RET-004`, `RET-005`).
- [ ] Priority aging prevents indefinite starvation (`RET-012`).
- [ ] Retry metadata persists durably in SQLite and survives reopen (`RET-003`, `RET-025`).
- [ ] Dead-letter operations remain inspectable and are never silently discarded (`RET-020`, `RET-021`).
- [ ] Recovery Studio uses shared clock subscription (no per-row timers) and documents browser timer throttling (`RET-027`).
