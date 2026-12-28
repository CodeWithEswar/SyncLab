# Example Applications Security Threat Model

- **Phase:** 34 — Real-World Applications
- **Master Threat Register:** [threat-model.md](./threat-model.md) (`TM-253`–`TM-260`)

| ID       | Threat                                      | Severity | Control                                                                                                | Verification                         |
| :------- | :------------------------------------------ | :------: | :----------------------------------------------------------------------------------------------------- | :----------------------------------- |
| `TM-253` | Concurrent overselling or lost sale updates |    P0    | `InventoryTransactionEngine` movement log + authoritative reject-insufficient-stock (`APP-011`, `013`) | `real-world-scenarios.test.ts` (PBT) |
| `TM-254` | Duplicate financial posting after lost ack  |    P0    | Idempotent receipt lookup by immutable `operationId` (`APP-007`, `008`)                                | `real-world-scenarios.test.ts`       |
| `TM-255` | Floating-point monetary rounding drift      |    P0    | Exact `BigInt` minor-unit strings + `CURRENCY_SCALES` (`APP-009`)                                      | `real-world-scenarios.test.ts`       |
| `TM-256` | Silent mutation of posted ledger entries    |    P0    | Immutable posted headers + explicit compensating reversals (`APP-010`, `016`)                          | `real-world-scenarios.test.ts`       |
| `TM-257` | Unbalanced double-entry journal posting     |    P0    | Pre-commit `totalDebits === totalCredits` check (`APP-004`)                                            | `real-world-scenarios.test.ts`       |
| `TM-258` | Notes XSS via unsafe HTML rendering         |    P0    | Plain-text `<textarea>` rendering; zero `dangerouslySetInnerHTML`                                      | `ExamplesGalleryPage.tsx`            |
| `TM-259` | Real PII / customer data in demo examples   |    P1    | Strictly synthetic demo data scoped to isolated demo IDs (`APP-018`, `019`)                            | `real-world-scenarios.ts`            |
| `TM-260` | Fake ERP / banking / sequence CRDT claims   |    P1    | Explicit laboratory disclaimers across UI & case studies (`APP-020`, `023`)                            | `ExamplesGalleryPage.tsx`            |
