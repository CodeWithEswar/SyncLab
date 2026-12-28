# Dataset & Domain Transaction Audit Checklist

Use during Stage E audits for Phase 25 and any change affecting schemas, domain transactions, synthetic generation, bulk jobs, or import/export pipelines.

## Schema & Validation Integrity
- [ ] Every dataset belongs to an authorized workspace and project (`DATA-001`).
- [ ] Published schema versions are immutable and never silently overwritten (`DATA-005`).
- [ ] Missing fields are distinguished from explicit `null` values without silent coercion.
- [ ] Nesting depth, field count, array length, and payload bytes are bounded; zero ReDoS regexes or arbitrary scripts (`DATA-004`).
- [ ] Unknown schema versions fail explicitly rather than being silently misinterpreted (`DATA-007`).
- [ ] Historical operation fingerprints are never rewritten during schema migrations (`DATA-029`).

## Inventory & Financial Ledger Invariants
- [ ] Inventory stock updates use immutable movements, never LWW quantity replacement (`DATA-010`, `DATA-016`).
- [ ] Warehouse transfers execute atomically and conserve total quantity.
- [ ] Concurrent overselling is rejected authoritatively; quantities are never silently clamped to zero.
- [ ] Monetary values use exact `BigInt` minor units with explicit currency decimal scale (`DATA-012`, `DATA-013`).
- [ ] Journal transactions balance exactly (`debits === credits`, ≥2 entries, positive amounts, single currency).
- [ ] Posted journal entries are immutable and corrected only via linked compensating reversals (`DATA-014`, `DATA-015`).
- [ ] Duplicate delivery / lost-acknowledgement retries return the original receipt with one DB effect (`DATA-011`).

## Synthetic Data, Bulk Jobs, Import/Export & Snapshots
- [ ] Synthetic data uses seeded deterministic PRNG and reserved example domains (`@example.invalid`) (`DATA-020`, `DATA-021`).
- [ ] Bulk jobs expose explicit atomicity mode, bounded chunks, partial failures, and idempotent resume (`DATA-018`, `DATA-019`).
- [ ] CSV parser follows RFC 4180; JSON importer blocks prototype-pollution keys and strips server-controlled metadata (`DATA-022`).
- [ ] CSV exports neutralize spreadsheet formula-injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) (`DATA-023`).
- [ ] Reset safety checks pending ops, unresolved conflicts, and active experiments before allowing reset (`DATA-024`).
- [ ] Snapshots record consistency boundaries and canonical SHA-256 checksums (`DATA-025`).
- [ ] Statistics reflect real observations with local vs authoritative separation (`DATA-026`, `DATA-031`).
- [ ] Zero arbitrary SQL execution or production financial/inventory claims (`DATA-032`, `DATA-033`).
