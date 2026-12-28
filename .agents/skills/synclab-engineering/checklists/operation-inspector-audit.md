# Operation Inspector & Queue Intelligence Audit Checklist

- [ ] Immutable operation envelopes remain strictly read-only (`OPS-001`, `OPS-011`).
- [ ] Operation ID stays stable across retries and lost-acknowledgement recovery (`OPS-002`, `OPS-008`).
- [ ] Allowlist header & payload redaction blocks `authorization`, `cookie`, tokens, secrets, passwords, and `service_role` (`OPS-017`, `OPS-018`).
- [ ] Missing receipt or timeout is never displayed as confirmed rollback (`OPS-006`, `OPS-007`).
- [ ] Dead-letter planner blocks silent payload mutation and links corrected operations via new identities (`OPS-010`, `OPS-012`).
- [ ] Bounded diagnostic ring buffer never evicts required sync receipts or active queue items (`OPS-025`, `OPS-029`).
- [ ] Trace projection marks completeness explicitly and never fabricates missing spans (`OPS-021`, `OPS-022`).
- [ ] Checkpoints and leases cannot be edited directly from inspection UI (`OPS-015`, `OPS-016`).
- [ ] Zero arbitrary HTTP replay or SSRF controls (`OPS-019`).
- [ ] Zero unresolved P0 or P1 findings (`OPS-030`).
