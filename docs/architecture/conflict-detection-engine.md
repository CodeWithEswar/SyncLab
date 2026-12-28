# SyncLab Conflict Detection Engine Architecture

## Detection vs. Resolution Boundary (`CON-002`, `CON-018`)

- **Phase 16:** Determines causal relationships (`before`, `after`, `equal`, `concurrent`, `unknown`, `incompatible`).
- **Phase 17 (this engine):** Computes structural diffs, detects overlap/tombstones/schema/domain constraints, deduplicates, persists evidence, and blocks conflicted dependents.
- **Phase 18 (next):** Executes authorized resolution strategies (LWW, field merge, 3-way merge, manual resolution).

## Complexity Summary (`CON-028`)

- `deepStructuralEqual`: `O(N)` bounded by `maxDepth = 16`.
- `computeStructuralDiff`: `O(N log K)` per object level (sorted keys for deterministic output), iterative stack.
- `computeThreeWayDiff`: `O(|L| * |R|)` path-overlap comparison bounded by `maxEntries = 500`.
- `analyzeConflictDependencies`: `O(V + E)` iterative BFS over `DependencyGraph`.

## Retry Dispositions (`CON-015`)

Conflicts are **not** transient network errors:

- `requires_resolution` — Awaits Phase 18 strategy or authorized review.
- `awaiting_evidence` — Missing common ancestor or incomplete causality.
- `dependency_blocked` — Predecessor conflict unresolved.
- `permanent_rejection` — Incompatible schema version or causal domain.
