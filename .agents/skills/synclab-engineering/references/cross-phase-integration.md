# Cross-Phase Integration (`INT-001`–`INT-018`)

Permanent governance ensuring SyncLab operates as one cohesive platform rather than isolated phases.

## Permanent Rules

| ID | Rule |
| :--- | :--- |
| `INT-001` | Every new feature must identify its upstream and downstream dependencies. |
| `INT-002` | Existing authoritative modules must be reused. |
| `INT-003` | Do not create duplicate engines, providers, stores, authentication systems, or database adapters. |
| `INT-004` | Shared contracts must have one authoritative definition. |
| `INT-005` | Breaking contract changes require migration planning and an ADR. |
| `INT-006` | UI components must consume actual domain services. |
| `INT-007` | Every persistent mutation must follow the established transaction architecture. |
| `INT-008` | Every protected operation must use the existing authorization engine. |
| `INT-009` | Every tenant-scoped operation must use verified resource context. |
| `INT-010` | Account, workspace, project, and device changes must invalidate obsolete execution contexts. |
| `INT-011` | Events representing durable success must be emitted after commit. |
| `INT-012` | New modules must not bypass existing queue, mutation, or synchronization rules. |
| `INT-013` | Previous-phase regression tests must remain operational. |
| `INT-014` | Every phase report must include a cross-phase integration matrix. |
| `INT-015` | Missing integration tests must not be represented as verified functionality. |
| `INT-016` | New features must use the established Graphite design system and shared shadcn/ui components. |
| `INT-017` | Future phases must extend existing routes, stores, and services rather than create competing implementations. |
| `INT-018` | Critical integration defects must be resolved before phase completion. |
