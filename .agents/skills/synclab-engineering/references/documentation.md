# Documentation Standards

## Core Documentation Set

Maintain accurate, up-to-date documentation as the repository evolves:

- `README.md` — identity, prerequisites, quickstart, scripts, repo layout, limitations
- `docs/architecture/` — system overview, package boundaries, runtime diagrams, data flow
- `docs/adr/` — Architecture Decision Records (numbered, immutable context once accepted; supersede via new ADR)
- `docs/security/` — threat model, trust boundaries, deferred controls
- `docs/phases/` — structured phase completion reports
- Environment variable reference (`.env.example` + docs)
- Database schema & synchronization protocol specs (introduced in their respective phases)
- Testing guide, performance methodology, troubleshooting guide, contribution guidelines, and changelog (introduced as needed)

## Accuracy Rules

- **Describe actual behavior only.** Clearly mark planned or deferred features as planned/future — never document them as implemented.
- Keep cross-links valid and relative within the repo.
- Format diagrams with supported Mermaid syntax (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram`, `classDiagram`).
- Cite exact commands and real outputs in phase and audit reports.
