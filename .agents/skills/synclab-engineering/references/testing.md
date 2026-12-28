# Testing & Verification Standards

## Layered Testing Strategy

| Layer | Purpose | Primary Tools |
| :--- | :--- | :--- |
| Unit | Pure algorithms, validation schemas, clocks, queues, state machines | Vitest |
| Integration | SQLite transactions, PG constraints/RLS, Fastify routes via `inject()`, adapters | Vitest + isolated DBs |
| Property-Based | Idempotency, determinism, convergence, causal order, CRDT laws, checkpoints | `fast-check` |
| End-to-End | Complete user journeys (offline edit, reconnect, duplicate, conflict, recovery) | Playwright |
| Chaos | Network drop, delay, lost ack, duplicate delivery, crash/restart recovery | Simulation engine / Vitest |
| Load | API throughput, sync batching, bounded concurrency | k6 (later phases) |
| Regression | Prevent recurrence of confirmed defects | Matching layer above |

## Testing Integrity Rules

- **Never mark unexecuted tests as passed.**
- **Never delete failing tests or weaken assertions merely to obtain green output.**
- **Never fabricate coverage, pass counts, or benchmark numbers.**
- Use deterministic fixtures and seeded randomness; isolate test state per run.
- Never run destructive tests against production environments.
- Explicitly distinguish mocked tests from real integration tests.
- Record every skipped test and its exact reason.
