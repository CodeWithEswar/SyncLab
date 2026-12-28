# Example Application Architecture

Phase 34 integrates four real-world domain applications into `/examples` (`ExamplesGalleryPage.tsx`) backed by reusable scenario runners in `packages/core/src/domains/real-world-scenarios.ts`:

- **Inventory** — `InventoryTransactionEngine` (immutable movements, overselling rejection, atomic transfers).
- **Tasks** — Live `@synclab/react` `<SyncProvider>` collection + `mergeConcurrentTaskEdits` three-way merge.
- **Financial Ledger** — `FinancialLedgerEngine` (exact `BigInt` minor units, double-entry invariant, lost-ack idempotency, compensating reversals).
- **Notes** — Plain-text draft editor + `detectNoteBodyConflict` conservative conflict handling (no real-time sequence CRDT claims).

## Related Documents

- [Governance Reference (`APP-001`–`025`)](../../.agents/skills/synclab-engineering/references/example-application-architecture.md)
- [Threat Model](../security/example-applications-threat-model.md)
- [Credo Integration Blueprint](../integrations/credo-blueprint.md)
- [Focus Integration Blueprint](../integrations/focus-blueprint.md)
