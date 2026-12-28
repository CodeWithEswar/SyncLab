# Distributed Systems & Synchronization Standards

## Fundamental Guarantees

- Explicitly state the consistency model; never claim strong consistency unless implemented and verified.
- Assign durable, client-generated operation IDs (`op_id`).
- Design for **at-least-once delivery** and deduplicate server effects via **transactional idempotency** — never claim exactly-once network delivery.
- Maintain durable synchronization checkpoints/cursors and handle: out-of-order delivery, duplicate delivery, lost acknowledgements, disconnects, server restarts, process/worker termination, partial batch failures, stale clients, and deletion tombstones.
- Define explicit tombstone/change-log retention windows and full-resynchronization fallback when a client's cursor falls behind retention.

## Core Algorithms

Implement algorithms only when needed, as pure, independent, tested modules documenting time/space complexity, invariants, supported data types, and limitations:

- Logical clocks (Lamport), vector clocks, hybrid logical clocks (HLC)
- Priority queues, exponential backoff with jitter
- Dependency ordering, topological sorting
- Three-way merge, field-level merge, CRDTs
- Canonical serialization, state checksums
- Seeded PRNGs, deterministic virtual event schedulers

## Conflict Resolution

- Distinguish causal ordering from true concurrency; never silently discard conflicting writes.
- Make resolution policies explicit and deterministic; preserve conflict history and validate manual resolutions.
- Use domain-specific operations for financial, counter, or inventory semantics — generic LWW is unsafe there.
- Never claim CRDTs automatically enforce arbitrary cross-field business invariants.

## Realtime & Simulation

- **Supabase Realtime** is a wake-up/notification hint only; persistent change logs and checkpoints are the authoritative recovery mechanism for missed events.
- Simulations use **seeded randomness** and **virtual clocks** (decoupled from wall-clock time) for reproducible replay.
- Strictly isolate fault injection from production infrastructure; record every injected fault and resulting state transition. Clearly label simulated vs real failures.
