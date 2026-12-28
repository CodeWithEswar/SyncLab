# Comprehensive Security, Privacy & DevSecOps Reference (`SEC-001`–`SEC-030`)

> Permanent governance for SyncLab defense-in-depth security, OWASP hardening, Supabase RLS, API/sync security, privacy engineering, redaction, secret scanning, and DevSecOps release gates.

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `SEC-001` | Deny access by default. |
| `SEC-002` | Apply least privilege. |
| `SEC-003` | Never trust client-supplied authorization claims. |
| `SEC-004` | Authenticate and authorize every protected operation. |
| `SEC-005` | Enforce tenant isolation at every applicable boundary. |
| `SEC-006` | Validate all untrusted inputs. |
| `SEC-007` | Never expose service-role credentials to clients. |
| `SEC-008` | Never commit secrets to Git. |
| `SEC-009` | Never log access tokens, refresh tokens or passwords. |
| `SEC-010` | Use parameterized database queries. |
| `SEC-011` | Never execute arbitrary user-supplied code. |
| `SEC-012` | Never treat hidden UI controls as authorization. |
| `SEC-013` | Enforce authoritative domain invariants server-side. |
| `SEC-014` | Operation identity is not authentication. |
| `SEC-015` | Payload hashes are not authorization. |
| `SEC-016` | Logical clocks are untrusted input. |
| `SEC-017` | Preserve immutable operation identity during retries. |
| `SEC-018` | Prevent unauthorized receipt and checkpoint access. |
| `SEC-019` | Bound every untrusted resource allocation. |
| `SEC-020` | Isolate guest and failure simulation environments. |
| `SEC-021` | Never silently discard pending transactions. |
| `SEC-022` | Never invent custom cryptographic primitives. |
| `SEC-023` | Use maintained security libraries. |
| `SEC-024` | Minimize collection of personal information. |
| `SEC-025` | Redact sensitive diagnostic information before export. |
| `SEC-026` | Require security regression tests for vulnerability fixes. |
| `SEC-027` | Never suppress security findings without documented justification. |
| `SEC-028` | Never claim compliance certification without independent evidence. |
| `SEC-029` | Never perform unauthorized production security testing. |
| `SEC-030` | No unresolved P0 or P1 findings at release readiness. |

## Related Documents

- [Master Threat Model](../../../../docs/security/threat-model.md)
- [Incident Response Playbook](../../../../docs/security/incident-response.md)
- [Privacy & Data Retention Model](../../../../docs/security/privacy-model.md)
