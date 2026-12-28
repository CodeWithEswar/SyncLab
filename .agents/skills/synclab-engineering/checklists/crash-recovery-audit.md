# Crash Recovery & Execution Consistency Audit Checklist

Execute whenever modifying persistent execution state, workers, leases, checkpoints, startup initialization, or recovery UI.

- [ ] **REC-001 / REC-002:** In-memory state is reconstructable or discarded safely after restart.
- [ ] **REC-003 / REC-024:** Critical transitions persist durable journal entries without leaking tokens, headers, or private payloads.
- [ ] **REC-004 – REC-007:** Unknown outcomes preserve original `operationId` and fingerprint and reconcile receipts before re-execution.
- [ ] **REC-008 / REC-009:** Repeated recovery runs are idempotent and produce zero duplicate authoritative effects.
- [ ] **REC-010 – REC-013:** Worker generations and fencing tokens reject stale responses and obsolete local transitions.
- [ ] **REC-014:** Checkpoints advance atomically only with durable application of remote changes; never reset silently to `0`.
- [ ] **REC-015 – REC-019:** Corruption and newer schemas halt affected writes cleanly; zero automatic database reset.
- [ ] **REC-020 / REC-021:** Account/workspace/project/device switches invalidate stale recovery plans and enforce current auth/RBAC.
- [ ] **REC-022 / REC-023:** Worker restarts and recovery steps remain bounded by backoff, retry budgets, and circuit breakers.
- [ ] **REC-025:** Journal retention never purges evidence referenced by unresolved operations.
- [ ] **REC-026 – REC-028:** Clean shutdown markers remain advisory; integrity checks report explicit `verified`/`failed`/`not_checked`/`unsupported`/`blocked` statuses.
- [ ] **REC-029:** Browser limitations (timer throttling, storage eviction, device loss) are surfaced honestly.
- [ ] **REC-030:** Deterministic crash-injection and multi-device WAL recovery tests pass.
