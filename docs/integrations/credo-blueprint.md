# Credo Integration Blueprint (Future — Not Modified in Phase 34)

Proposed mapping for integrating SyncLab into **Credo** (financial/loan management) once native React Native storage adapters are implemented and verified:

| Credo Concept      | SyncLab Mapping                                       | Notes                                                                   |
| :----------------- | :---------------------------------------------------- | :---------------------------------------------------------------------- |
| People / Borrowers | Reactive collections (`useCollection`)                | Scoped per authenticated user/workspace                                 |
| Loans              | Versioned domain records                              | Immutable loan terms + status transitions                               |
| Repayments         | Immutable financial operations (`operationId`)        | Prevents duplicate repayment on lost ack                                |
| Settlements        | Balanced double-entry postings (`BigInt` minor units) | Zero floating-point math                                                |
| Offline Queue      | Durable SQLite outbox + reconciliation view           | Requires **Expo SQLite / Android native adapter** (not yet implemented) |

> **Status:** Blueprint only. Credo's repository was not modified; native mobile adapters and dedicated financial compliance review remain required.
