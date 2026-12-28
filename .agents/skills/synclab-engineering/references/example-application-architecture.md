# Real-World Example Applications Reference (`APP-001`–`APP-025`)

> Permanent governance for SyncLab real-world example applications (Inventory, Tasks, Financial Ledger, Notes) and future product integration blueprints (Credo, Focus).

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `APP-001` | Every example must consume supported public SDK contracts. |
| `APP-002` | Never duplicate synchronization infrastructure. |
| `APP-003` | Domain rules must remain independent of presentation components. |
| `APP-004` | Authoritative business constraints must be enforced server-side. |
| `APP-005` | Offline acceptance does not imply authoritative acceptance. |
| `APP-006` | Durable local commits must remain distinguishable from cloud acknowledgement. |
| `APP-007` | Every logical transaction requires stable identity. |
| `APP-008` | Retries must preserve immutable operation identity. |
| `APP-009` | Financial values must never use unsafe floating-point arithmetic. |
| `APP-010` | Posted financial entries must remain immutable. |
| `APP-011` | Inventory balances must derive from validated movements. |
| `APP-012` | CRDT convergence does not guarantee business invariant preservation. |
| `APP-013` | Never silently overwrite conflicting financial or inventory transactions. |
| `APP-014` | Never discard pending operations during logout, reload or recovery. |
| `APP-015` | Multi-record atomicity must be verified before claiming it. |
| `APP-016` | Compensation must be explicit and auditable. |
| `APP-017` | Every application must enforce workspace isolation. |
| `APP-018` | Example data must be synthetic and privacy-safe. |
| `APP-019` | Guest demonstrations must remain isolated. |
| `APP-020` | Never fabricate business metrics or synchronization outcomes. |
| `APP-021` | Every application must support accessible offline workflows. |
| `APP-022` | Every application must include real integration tests. |
| `APP-023` | Every public example must document its limitations. |
| `APP-024` | Examples must work with packed SDK artifacts. |
| `APP-025` | No unresolved P0 or P1 findings at phase completion. |

## Related Documents

- [Example Application Architecture](../../../../docs/architecture/example-application-architecture.md)
- [Example Applications Threat Model](../../../../docs/security/example-applications-threat-model.md)
- [Offline Inventory Case Study](../../../../docs/case-studies/offline-inventory.md)
- [Collaborative Tasks Case Study](../../../../docs/case-studies/collaborative-tasks.md)
- [Financial Integrity Case Study](../../../../docs/case-studies/financial-integrity.md)
- [Document Synchronization Case Study](../../../../docs/case-studies/document-synchronization.md)
