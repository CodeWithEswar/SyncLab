# Idempotency & Replay Protection Audit Checklist

Use whenever modifying operation identity, fingerprinting, receipts, replay, retention, or retry behavior (`IDEM-001`–`IDEM-030`).

- [ ] Stable crypto-random `operationId` persisted before submission and preserved across retries (`IDEM-001`, `IDEM-002`).
- [ ] Versioned canonical serialization (`jcs-sha256-v1`) excludes volatile transport metadata (`IDEM-003`, `IDEM-004`).
- [ ] Server recomputes fingerprint independently; never trusts client hashes (`IDEM-018`, `IDEM-019`).
- [ ] Database uniqueness `(workspace_id, project_id, operation_id)` enforces final integrity (`IDEM-005`, `IDEM-006`, `IDEM-008`).
- [ ] Same `operationId` with mismatched fingerprint rejects `OPERATION_ID_REUSED` and preserves original receipt (`IDEM-009`).
- [ ] Concurrent duplicate requests (2/10/50/100) yield 1 authoritative effect, 1 receipt, and 1 change-log entry (`IDEM-012`, `IDEM-016`).
- [ ] Transient errors (`retryable`, auth, rate-limit) are never frozen as permanent receipts (`IDEM-017`).
- [ ] Receipt lookup requires auth + RBAC, bounds batch size, and treats missing receipts as uncertain rather than proof of non-execution (`IDEM-007`).
- [ ] Receipt pruning preserves compact identity tombstones (`operation_identity_tombstones`) so expired ops never silently re-execute (`IDEM-020`–`IDEM-022`).
- [ ] Automated cleanup defaults to dry-run only; never auto-deletes production receipts without approval.
- [ ] Push receipt reconciliation never advances pull checkpoints (`IDEM-024`).
