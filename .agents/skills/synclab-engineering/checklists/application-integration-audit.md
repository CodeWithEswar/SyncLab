# Real-World Application Integration & Domain Invariant Audit Checklist

Use when auditing Phase 34 or any application example, domain workflow, or external integration blueprint.

## SDK & Architecture Boundaries

- [ ] Application consumes `@synclab/sdk` and `@synclab/react` public exports only (`APP-001`, `APP-002`).
- [ ] Domain logic stays decoupled from React presentation components (`APP-003`).
- [ ] Offline commits remain visually distinct from authoritative acknowledgements (`APP-005`, `APP-006`).
- [ ] Example data is strictly synthetic and privacy-safe (`APP-018`, `APP-019`).

## Domain Invariants

- [ ] Inventory balances derive from immutable movements and never clamp oversold stock silently (`APP-011`, `APP-013`).
- [ ] Stock transfers conserve total inventory atomically (`APP-015`).
- [ ] Financial values use exact integer minor units / `BigInt` — zero floating-point math (`APP-009`).
- [ ] Posted journal entries are immutable; corrections use compensating reversals (`APP-010`, `APP-016`).
- [ ] Duplicate deliveries / lost acknowledgements produce one authoritative effect by `operationId` (`APP-007`, `APP-008`).
- [ ] Notes escape plain text/Markdown safely without executable HTML.

## Verification & Honesty

- [ ] Accessible UI verified with `axe-core` and non-color status labels (`APP-021`).
- [ ] Limitations documented honestly (not a banking platform, ERP, or sequence CRDT editor) (`APP-020`, `APP-023`).
- [ ] Unresolved P0/P1 findings count = 0 (`APP-025`).
