# Operation Inspection & Queue Intelligence Reference (`OPS-001`–`OPS-030`)

> Permanent governance for SyncLab operation inspection, persistent outbox/inbox explorers, request/response redaction, retry debugging, dead-letter recovery, leases, checkpoints, and synchronization trace correlation.

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `OPS-001` | Immutable operation envelopes must never be modified by debugging controls. |
| `OPS-002` | Operation identity must remain stable across transport retries. |
| `OPS-003` | Queue state and authoritative record state must remain distinct. |
| `OPS-004` | A transmitted request does not prove server receipt. |
| `OPS-005` | Server receipt does not necessarily prove authoritative commit. |
| `OPS-006` | A timeout does not prove rollback. |
| `OPS-007` | A missing receipt does not automatically prove non-execution. |
| `OPS-008` | Unknown outcomes must use existing reconciliation workflows. |
| `OPS-009` | Retry actions must respect existing retry policies. |
| `OPS-010` | Dead-letter recovery must not silently generate new operation identities. |
| `OPS-011` | Original rejected operations must remain immutable. |
| `OPS-012` | Corrected operations must use new linked identities where required. |
| `OPS-013` | Queue inspection must not mutate queue state. |
| `OPS-014` | Dependency constraints must remain enforced. |
| `OPS-015` | Lease ownership and fencing must never be bypassed. |
| `OPS-016` | Checkpoints must never be manually advanced without durable application evidence. |
| `OPS-017` | Debugging tools must not expose authorization credentials. |
| `OPS-018` | Sensitive payloads must be redacted according to permissions. |
| `OPS-019` | Request inspection must not enable unrestricted request replay. |
| `OPS-020` | Correlation identifiers are not authorization credentials. |
| `OPS-021` | Trace relationships must originate from actual evidence. |
| `OPS-022` | Concurrent events must not be assigned fabricated causal ordering. |
| `OPS-023` | Financial and inventory domain invariants must remain enforced. |
| `OPS-024` | Local queue deletion must not be treated as authoritative cancellation. |
| `OPS-025` | Diagnostic retention must not compromise synchronization correctness. |
| `OPS-026` | Diagnostic failures must not corrupt business transactions. |
| `OPS-027` | Observed and estimated metrics must remain distinguishable. |
| `OPS-028` | Every administrative recovery action must be authorized and audited. |
| `OPS-029` | All resource-intensive inspection must remain bounded. |
| `OPS-030` | No unresolved P0 or P1 findings at phase completion. |

## Core Principles
- **Allowlist-first redaction:** Header inspection permits only safe diagnostic headers (`content-type`, `x-request-id`, `x-correlation-id`, `x-sync-protocol`, `retry-after`, `content-length`); all credential/cookie/token/secret headers and nested keys are always redacted (`[REDACTED]`).
- **Metadata-first bounded retention:** `BoundedDiagnosticRingBuffer` drops oldest nonessential diagnostic observations while never purging required idempotency receipts, active queue entries, conflicts, or recovery journals.
- **Honest unknown outcomes:** Lost acknowledgements preserve `operationId` and trigger receipt reconciliation — never silent regeneration or rollback assumptions.
