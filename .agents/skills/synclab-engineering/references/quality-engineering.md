# SyncLab — Quality Engineering Governance (`QA-001`–`QA-030`)

This reference establishes permanent QA, testing, reliability, defect lifecycle, and release readiness rules across SyncLab. It complements [`testing.md`](./testing.md) and [`security-hardening.md`](./security-hardening.md) without duplicating domain specifications.

## Permanent Quality Rules

- **QA-001:** Every critical requirement must have reproducible verification evidence.
- **QA-002:** Never fabricate passing tests, counts, or coverage numbers.
- **QA-003:** Never hide, skip silently, or delete failing tests.
- **QA-004:** Never weaken assertions merely to obtain a passing result.
- **QA-005:** Test observable behavior and invariants rather than incidental implementation details.
- **QA-006:** Use real infrastructure (e.g., file-backed WAL SQLite, Fastify inject) for critical integration verification.
- **QA-007:** Clearly distinguish mocked, simulated/educational, and real-infrastructure tests.
- **QA-008:** Every confirmed defect requires a regression test where feasible.
- **QA-009:** Tests must be deterministic and reproducible.
- **QA-010:** Record fixed random seeds for property-based (`fast-check`) tests.
- **QA-011:** Preserve failing counterexamples and convert them into permanent regression cases.
- **QA-012:** Use isolated test environments (temp directories, unique namespaces) and clean up unconditionally.
- **QA-013:** Never use real customer/production data in destructive tests.
- **QA-014:** Never run uncontrolled production load tests.
- **QA-015:** Verify transaction atomicity (record + outbox commit or roll back together).
- **QA-016:** Verify stable immutable operation identity across retries.
- **QA-017:** Verify duplicate prevention via authoritative receipts within retention.
- **QA-018:** Verify unknown-outcome recovery after response loss.
- **QA-019:** Verify checkpoint advancement never skips unapplied changes.
- **QA-020:** Verify strict tenant and account isolation (caches, queues, DB, API).
- **QA-021:** Verify supported CRDT algebraic laws and convergence at compatible boundaries.
- **QA-022:** Verify domain invariants (non-negative inventory, balanced double-entry ledger).
- **QA-023:** Verify WCAG 2.2 AA accessibility (`axe-core` + keyboard support).
- **QA-024:** Verify explicit resource disposal (DB handles, statement caches, listeners, workers).
- **QA-025:** Do not use arbitrary sleeps as the default synchronization mechanism in tests.
- **QA-026:** Do not conceal flaky tests through unlimited retries.
- **QA-027:** Coverage percentage alone is not proof of correctness.
- **QA-028:** Missing critical verification evidence blocks release readiness.
- **QA-029:** Preserve sanitized test artifacts only (never secrets or unredacted tokens).
- **QA-030:** Zero unresolved `P0` or `P1` defects permitted at release readiness.

## Defect Lifecycle & Severity

- Severities: `P0` (data loss / security compromise), `P1` (major functionality / reliability failure), `P2` (significant usability/perf/maintainability issue), `P3` (minor defect), `P4` (informational).
- Lifecycle states: `reported -> triaged -> confirmed -> in_progress -> awaiting_verification -> resolved` (or `reopened`, `deferred`, `not_reproducible`).

## Release-Blocking Conditions

Release readiness MUST be `blocked` or `failed` when any durably admitted operation can be silently lost, duplicate authoritative effects occur within retention, checkpoints skip changes, tenant isolation/authz fails, financial or inventory invariants fail, production builds fail, critical tests remain blocked, or any unresolved `P0`/`P1` defect exists.
