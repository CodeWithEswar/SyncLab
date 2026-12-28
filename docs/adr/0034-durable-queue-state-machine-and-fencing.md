# ADR-0034: Durable Queue State Machine & Monotonic Fencing Tokens

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 10 — Persistent Outbox & Inbox Engine

## Context

Multiple workers, browser tabs, or post-reload recovery routines may compete to claim and update pending synchronization operations in `local_outbox`. Without an explicit state machine and fencing mechanism, stale workers can overwrite newer state, drop pending mutations, or mark operations acknowledged prematurely.

## Decision

1. Enforce an explicit 9-state outbox transition matrix (`pending`, `claimed`, `in_flight`, `acknowledged`, `retry_waiting`, `outcome_unknown`, `conflict`, `rejected`, `dead_letter`) inside atomic `BEGIN IMMEDIATE` transactions.
2. Separate immutable operation envelope columns (`operation_id`, `canonical_envelope`, `fingerprint`, `local_sequence`, `predecessor_operation_id`) from mutable delivery metadata (`status`, `priority`, `claim_owner`, `lease_id`, `lease_expires_at`, `fencing_token`, `dispatch_attempt_count`, `next_eligible_at`, error metadata).
3. Allocate strictly monotonic fencing tokens from `local_fencing_state` (`id = 1`) on every claim and verify exact `claim_owner` + `fencing_token` on every owned transition.
4. Distinguish pre-dispatch (`claimed` → `pending`) from possibly-dispatched (`in_flight` → `outcome_unknown`) lease expiration so uncertain deliveries never lose identity.
5. Require explicit `authoritativeEvidence` before transitioning to `acknowledged`.
6. Record every transition in append-only `local_queue_events`.

## Consequences

- Stale workers are rejected deterministically without corrupting durable state.
- SQLite migration `0005-persistent-queues-and-inbox` safely rebuilds `local_outbox` while preserving all Phase 09 rows verbatim.
- `local_outbox` updates carry slightly more column writes per transition in exchange for full auditability and crash safety.
