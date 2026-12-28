# Network Failure Injection & Transport Integrity Audit Checklist

Use alongside [`network-failure-architecture.md`](../references/network-failure-architecture.md) (`NET-001`–`NET-035`).

## Isolation & Safety

- [ ] Fault injection never touches OS networking, auth endpoints, or unrelated devices (`NET-001`–`003`, `025`, `026`).
- [ ] All probabilities (`0..1`), latencies, duplicate copies, reorder windows, and bandwidth budgets are strictly validated and bounded (`NET-017`, `030`).
- [ ] Emergency disable cancels pending simulated events without clearing outboxes or resetting databases (`NET-027`).

## Fault Semantics & Idempotency

- [ ] Request loss drops **before** calling transport; response loss suppresses **after** dispatch (`NET-004`, `005`).
- [ ] Duplicate delivery preserves original immutable operation identity (`NET-007`).
- [ ] Faults never fabricate `200 OK` acknowledgements or mutate operation payloads (`NET-010`, `033`).
- [ ] Network simulation introduces zero hidden retries (`NET-019`, `020`).

## Determinism, Clocks & UI

- [ ] Simulation decisions derive from isolated seeded PRNG streams — never `Math.random()` or used for credentials (`NET-013`, `014`).
- [ ] Virtual simulation time is strictly separate from wall-clock auth expiry (`NET-015`, `016`).
- [ ] Stale execution generations cannot dispatch or deliver outcomes (`NET-029`).
- [ ] Network Conditions Studio reuses `@synclab/ui` Graphite primitives, exposes numeric inputs alongside range controls, and labels illustrative profiles honestly (`NET-032`).
