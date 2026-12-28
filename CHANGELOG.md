# Changelog

All notable changes to SyncLab are documented here. Entries reflect actual repository history without fabricated release dates or published npm versions.

## [Unreleased]

### Added (Phases 16–35, Local Workspace)

- **Phases 16–20:** Logical clocks (Lamport, Vector, HLC), conflict detection & three-way diff, deterministic resolution strategies, CRDT engine (G/PN-Counter, G/OR-Set, LWW-Register, Map), and consistency/Merkle verification.
- **Phases 21–24:** Virtual device runtime manager, React Flow topology playground, network failure injection engine, and chaos engineering studio.
- **Phases 25–28:** Dynamic datasets & domain transaction engines (inventory, double-entry ledger, tasks, notes), conflict inspector & visual merge panel, operation inspector & DLQ planner, and deterministic time machine.
- **Phases 29–30:** Observability command center (Welford stats, compatible histogram merging, cardinality guards, freshness health, event-based SLOs) and Benchmark Studio (capacity simulator, seeded workloads, closed/open-loop runner, curated Algorithm Arena, regression policies).
- **Phases 31–33:** `@synclab/sdk` (`0.1.0-alpha.1`, private), `@synclab/cli` (`synclab`, `0.1.0-alpha.1`, private), and `@synclab/react` (`0.1.0-alpha.1`, private) plus `/sdk`, `/cli`, and `/react` explorers.
- **Phases 34–35:** Real-world applications gallery (`/examples`: Inventory, Tasks, Financial Ledger, Notes), case studies, Credo/Focus blueprints, interactive `/docs` portal with real `@synclab/algorithms` Lamport clock playground, contributor docs, and automated `scripts/check-docs.mjs`.

### Previously Committed & Pushed (`658961d`)

- **Phases 01–15:** Monorepo foundation, Graphite design system, application shell, auth/RBAC, multi-tenant workspaces, PostgreSQL migrations (live on Supabase through Phase 13), SQLite offline engine, `sync/v1` protocol, local mutations, persistent queues, push/pull sync, idempotency, retries, and crash recovery.
