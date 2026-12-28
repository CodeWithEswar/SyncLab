# Dataset & Domain Transaction Engineering Reference (`DATA-001`–`DATA-035`)

> Permanent governance for SyncLab datasets, dynamic collection schemas, domain transaction engines, synthetic generation, bulk operations, imports/exports, snapshots, and invariant verification.

## Mandatory Dataset Engineering Rules

| Rule | Requirement |
| :--- | :--- |
| `DATA-001` | Every dataset must belong to an authorized workspace and project. |
| `DATA-002` | Every record must reference a compatible collection schema. |
| `DATA-003` | Schema definitions must be declarative, validated, and versioned. |
| `DATA-004` | Arbitrary executable validation scripts are prohibited. |
| `DATA-005` | Published schema versions must remain immutable. |
| `DATA-006` | Schema migrations must preserve existing records and pending operations. |
| `DATA-007` | Unknown schema versions must not be silently interpreted. |
| `DATA-008` | All local record mutations must use the existing mutation engine. |
| `DATA-009` | All authoritative mutations must use existing synchronization services. |
| `DATA-010` | Domain operations must preserve their original immutable intent. |
| `DATA-011` | Transaction retries must preserve logical operation identity. |
| `DATA-012` | Monetary calculations must use exact supported numeric representations. |
| `DATA-013` | Financial balances must not use floating-point arithmetic. |
| `DATA-014` | Posted financial journal entries must remain immutable. |
| `DATA-015` | Financial corrections must use explicit compensating entries. |
| `DATA-016` | Inventory constraints must be enforced authoritatively. |
| `DATA-017` | CRDT convergence does not prove business invariant correctness. |
| `DATA-018` | Bulk operations must have explicit atomicity semantics. |
| `DATA-019` | Partial failures must remain visible. |
| `DATA-020` | Synthetic records must be distinguishable from imported records. |
| `DATA-021` | Synthetic generators must not expose actual personal information. |
| `DATA-022` | Imported files must be validated before mutation. |
| `DATA-023` | Exports must respect tenant and field-level authorization. |
| `DATA-024` | Dataset resets must not silently discard unsynchronized operations. |
| `DATA-025` | Snapshots must identify their consistency boundaries. |
| `DATA-026` | Device-local state must remain distinguishable from authoritative state. |
| `DATA-027` | Pending local transactions must not be presented as committed transactions. |
| `DATA-028` | Record deletion must preserve existing tombstone semantics. |
| `DATA-029` | Schema changes must not rewrite historical operation fingerprints. |
| `DATA-030` | Dataset generation must respect resource quotas. |
| `DATA-031` | Dataset statistics must originate from actual observations. |
| `DATA-032` | No arbitrary SQL execution may be exposed to ordinary users. |
| `DATA-033` | No production financial or inventory guarantees may be claimed for laboratory simulations. |
| `DATA-034` | Every critical domain invariant must have automated tests. |
| `DATA-035` | No unresolved P0 or P1 findings may remain at phase completion. |

## Core Architectural Decisions

- **Single Canonical Schema Registry:** Frontend, SQLite, and Fastify share declarative `CollectionSchemaV1` contracts and `validateRecordAgainstSchema`. Published schema versions are immutable; incompatible schema edits produce explicit compatibility classifications (`compatible`, `compatible_with_defaults`, `requires_migration`, `breaking`, `unsupported`, `requires_manual_review`).
- **Exact Monetary Precision:** Use `BigInt` integer minor units paired with explicit ISO currency codes and per-currency decimal scale (`JPY`: 0, `USD`/`EUR`/`INR`: 2, `KWD`/`BHD`: 3). Zero JavaScript floating-point arithmetic is permitted for authoritative balances.
- **Double-Entry Bookkeeping:** Every posted journal transaction requires at least two entries with positive amounts, single currency, and `sum(debits) === sum(credits)`. Posted entries are immutable; corrections require compensating reversal transactions linked to the original transaction ID.
- **Immutable Inventory Movements:** Stock is derived from opening balance plus immutable movements (`receive`, `sell`, `adjust`, `transfer`, `reserve`, `release-reservation`, `fulfill-reservation`, `reverse-movement`). Warehouse transfers are atomic single transactions conserving total stock. Concurrent overselling is rejected authoritatively without silently clamping quantities to zero.
- **Import/Export Security:** RFC 4180 CSV parser (no naive string splitting), versioned JSON import with prototype-key blocking (`__proto__`, `constructor`, `prototype`), bounded file/row/depth quotas, and CSV formula-injection neutralization (leading `'`) on export.
