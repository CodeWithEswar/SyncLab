# ADR-0047: Exponential Backoff Defaults, Full Jitter & Seeded Determinism

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 14 — Intelligent Retry & Resilience Engine

## Context

Synchronized reconnects of large offline queues with fixed or unjittered exponential backoff create retry storms against the API and database.

## Decision

1. Place pure scheduling math in `@synclab/algorithms` (`calculateExponentialBackoff`, `computeJitteredDelay`, `parseRetryAfterHeader`, `TokenBucketBudget`, `createSeededRng`).
2. Default policy (`retry-v1`): `baseDelayMs: 1000`, `multiplier: 2`, `maxDelayMs: 60000`, `maxAttempts: 8`, `maxElapsedMs: 900000`, `jitter: 'full'`.
3. Support `none`, `full`, `equal`, and `decorrelated` jitter with injectable RNG (seeded Mulberry32 strictly for previews/tests/simulations, never security IDs).
4. Respect valid HTTP `Retry-After` floors (delay-seconds and HTTP-date) clamped safely against malicious/excessive delays.

## Consequences

- Verified in deterministic test (`retry.test.ts`): 1,000 synchronized reconnect retries hit 1 spike bucket under `none` vs ≥10 distinct 250ms buckets under `full` jitter.
