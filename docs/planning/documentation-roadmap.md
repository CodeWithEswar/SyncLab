# SyncLab Documentation Roadmap

Master tracker reconciled with the centralized registry in `apps/web/src/features/docs/docs-registry.ts` (Phase 00).

## Coverage Summary

| Metric             |                                                              Count |
| :----------------- | -----------------------------------------------------------------: |
| Categories         |                                                                 12 |
| Total destinations | 110 _(109 proposed + 1 preserved published Network failures page)_ |
| Internal pages     |                                                                107 |
| External links     |                                                                  3 |
| Published          |                                                                 27 |
| Planned            |                                                                 80 |
| Draft              |                                                                  0 |
| Archived           |                                                                  0 |

## Implementation Sequence

| Phase | Category                         |   Destinations | Status                             |
| :---- | :------------------------------- | -------------: | :--------------------------------- |
| 00    | Navigation, routing & foundation | Infrastructure | Complete                           |
| 01    | Getting started                  |              5 | 5 published (Complete)             |
| 02    | Core concepts                    |             11 | 11 published (Complete)            |
| 03    | Architecture                     |             10 | 10 planned                         |
| 04    | Simulation & engineering studios |             13 | 13 planned                         |
| 05    | Developer reference              |             10 | 4 published, 6 planned             |
| 06    | Algorithm Academy                |             14 | 3 published, 11 planned            |
| 07    | Guides                           |              9 | 9 planned                          |
| 08    | Reliability                      |              8 | 1 published, 7 planned             |
| 09    | Security & isolation             |              9 | 1 published, 8 planned             |
| 10    | Testing & quality                |              7 | 7 planned                          |
| 11    | Deployment & operations          |              7 | 7 planned                          |
| 12    | Resources                        |              7 | 2 published, 2 planned, 3 external |

## Published Pages (27)

| Phase | Category             | Title                         | Canonical Route                            |
| :---- | :------------------- | :---------------------------- | :----------------------------------------- |
| 01.01 | Getting started      | Introduction                  | `/docs`                                    |
| 01.02 | Getting started      | Quickstart                    | `/docs/getting-started/quickstart`         |
| 01.03 | Getting started      | Installation                  | `/docs/getting-started/installation`       |
| 01.04 | Getting started      | Project structure             | `/docs/getting-started/project-structure`  |
| 01.05 | Getting started      | Your first simulation         | `/docs/getting-started/first-simulation`   |
| 02.01 | Core concepts        | Offline-first architecture    | `/docs/concepts/offline-first`             |
| 02.02 | Core concepts        | Offline synchronization       | `/docs/concepts/synchronization`           |
| 02.03 | Core concepts        | Local persistence             | `/docs/concepts/local-persistence`         |
| 02.04 | Core concepts        | Operation lifecycle           | `/docs/concepts/operation-lifecycle`       |
| 02.05 | Core concepts        | Operation queues              | `/docs/concepts/operation-queues`          |
| 02.06 | Core concepts        | Push and pull synchronization | `/docs/concepts/push-pull-synchronization` |
| 02.07 | Core concepts        | Conflict resolution           | `/docs/concepts/conflict-resolution`       |
| 02.08 | Core concepts        | Idempotency                   | `/docs/algorithms/idempotency`             |
| 02.09 | Core concepts        | Replica convergence           | `/docs/algorithms/convergence`             |
| 02.10 | Core concepts        | Consistency models            | `/docs/concepts/consistency-models`        |
| 02.11 | Core concepts        | Network failures              | `/docs/concepts/network-failures`          |
| 05.02 | Developer reference  | TypeScript SDK                | `/docs/sdk/typescript-sdk`                 |
| 05.04 | Developer reference  | React hooks                   | `/docs/sdk/react-hooks`                    |
| 05.05 | Developer reference  | CLI reference                 | `/docs/cli/reference`                      |
| 05.09 | Developer reference  | Error codes                   | `/docs/reference/error-codes`              |
| 06.02 | Algorithm Academy    | Lamport logical clocks        | `/docs/algorithms/lamport-clocks`          |
| 06.03 | Algorithm Academy    | Vector clocks                 | `/docs/algorithms/vector-clocks`           |
| 06.06 | Algorithm Academy    | CRDT fundamentals             | `/docs/algorithms/crdts`                   |
| 08.01 | Reliability          | Guarantees & limits           | `/docs/reliability/guarantees-and-limits`  |
| 09.01 | Security & isolation | Security overview             | `/docs/security/guarantees`                |
| 12.01 | Resources            | Glossary                      | `/docs/resources/glossary`                 |
| 12.03 | Resources            | Changelog                     | `/docs/resources/changelog`                |

_(Core concepts track complete: 11/11 pages published including 02.08 Idempotency, 02.09 Replica convergence, and 02.10 Consistency models. Next section: Phase 03 Architecture — `03.01 System overview`, `03.02 Architecture diagram`, and `03.03 Synchronization engine`.)_

## External Resources (3)

- Contributing — `https://github.com/CodeWithEswar/SyncLab/blob/main/CONTRIBUTING.md`
- GitHub — `https://github.com/CodeWithEswar/SyncLab`
- Report an issue — `https://github.com/CodeWithEswar/SyncLab/issues`

## Registry Integrity Checks

Automated validation lives in `validateDocsRegistry()` (`apps/web/src/features/docs/docs-registry.ts`) and is enforced by `apps/web/src/__tests__/docs-registry.test.ts`:

- Duplicate IDs, paths, or slugs
- Missing titles or descriptions
- Invalid external URLs (`https://` enforced)
- Broken, duplicate, circular, or chained route aliases
- Empty published pages
