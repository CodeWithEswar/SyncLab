# SyncLab Documentation Architecture

Phase 35 provides both repository-level open-source documentation and an interactive browser portal (`/docs`):

- **Root Documentation:** `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `CODE_OF_CONDUCT.md`.
- **Interactive Portal (`apps/web/src/features/docs/DocsPortalPage.tsx`):** Searchable live references (`SDK_METHOD_REGISTRY`, `REACT_HOOK_REGISTRY`, `SDK_ERROR_CODES`), Guarantees & Limitations, Distributed Systems Glossary, and the **Lamport Logical Clock Playground** backed directly by `@synclab/algorithms`.
- **Automated Validator (`scripts/check-docs.mjs`):** Checks required files, internal Markdown links, and secret patterns (`pnpm check:docs`).
- **Deferred:** Standalone Next.js + Fumadocs `apps/docs` hosting (requires online packages and deployment approval).

## Related Documents

- [Governance Reference (`DOC-001`–`030`)](../../.agents/skills/synclab-engineering/references/documentation-architecture.md)
- [Documentation Threat Model](../security/documentation-threat-model.md)
- [ADR-0110](../adr/0110-source-derived-docs-portal.md)
- [ADR-0111](../adr/0111-real-algorithm-academy.md)
