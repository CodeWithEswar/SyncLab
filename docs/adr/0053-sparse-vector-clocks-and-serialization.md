# ADR-0053: Sparse Vector Clocks & Precision-Safe Decimal-String Serialization

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 16 — Distributed Logical Clock Engine

## Context

JavaScript `JSON.stringify` throws on `bigint` values, and standard IEEE 754 `number` values lose integer precision past `2^53 - 1`. Vector clocks also risk memory growth and prototype-pollution attacks if untrusted wire objects are parsed naively.

## Decision

1. Represent logical counters internally as `bigint` in `@synclab/algorithms` and serialize wire values strictly as validated non-negative decimal strings (`clockVersion: 1`).
2. Store sparse vector maps (omitting zero entries) with sorted UTF-16 key ordering.
3. Enforce explicit bounds (`maxReplicas: 128`, `maxSerializedBytes: 16384`, `maxCounter`, `maxHlcLogical: 65535`) and reject `__proto__`, `constructor`, and `prototype` keys (`CLK-014`–`CLK-018`).

## Consequences

- Zero precision loss across Node and browser runtimes; bounded resource footprint against vector-flooding attacks.
