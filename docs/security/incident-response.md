# SyncLab Incident Response Playbook

## 1. Exposed Credentials (Chat, Git, Logs, or Artifacts)

1. **Containment:** Immediately revoke/rotate affected tokens at the issuing provider (Google Cloud Console, Supabase Dashboard, GitHub Settings). Deleting text from the latest commit does **not** invalidate a leaked credential.
2. **Scope Review:** Inspect provider audit logs for unauthorized access during the exposure window.
3. **History Hygiene:** Never force-push or rewrite Git history without explicit repository owner authorization.
4. **Regression Guard:** Add matching pattern checks to `scripts/check-security.mjs` and `scripts/check-boundaries.mjs`.

## 2. Tenant Isolation or RLS Failure

1. Disable affected endpoint/feature path.
2. Preserve sanitized audit logs and query evidence without copying customer data.
3. Reproduce in an isolated test database with synthetic cross-tenant accounts.
4. Ship minimal SQL migration + negative cross-tenant regression test before re-enabling.

## 3. Financial / Inventory Integrity Discrepancy

1. Freeze automated compensation scripts; never edit balances directly.
2. Reconcile immutable movement/journal logs against receipts and change-log entries.
3. Remediate strictly via explicit compensating reversals linked to original `operationId`.

## 4. Malicious Dependency / Compromised Artifact

1. Pin or remove the affected package via lockfile update.
2. Re-run `pnpm audit --prod` and `npm pack --dry-run` tarball inspection.
3. Review CI workflow permissions and attestations before republishing.
