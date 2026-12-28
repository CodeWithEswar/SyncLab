# Conflict Inspection & Visual Merge Engineering Reference (`INS-001`–`INS-031`)

> Permanent governance for SyncLab conflict inspection, evidence retrieval, structural/text diffing, four-way merge drafts, stale-preview protection, causal/dependency visualization, and safe bulk resolution.

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `INS-001` | Conflict evidence must remain immutable. |
| `INS-002` | Displayed differences must originate from actual record versions. |
| `INS-003` | Missing common ancestor evidence must remain explicitly unavailable. |
| `INS-004` | Current authoritative state must not substitute for an unknown common ancestor. |
| `INS-005` | Missing values must remain distinguishable from `null` values. |
| `INS-006` | Structural equality must not depend on JSON object property order. |
| `INS-007` | Parent-child field overlap must be detected correctly. |
| `INS-008` | Array comparison must follow documented schema semantics. |
| `INS-009` | Visual text differences must not automatically authorize semantic merges. |
| `INS-010` | Conflict inspection must remain separate from conflict mutation. |
| `INS-011` | Resolution previews must not modify durable records. |
| `INS-012` | Resolution execution must use Phase 18. |
| `INS-013` | Every resolution must preserve its original evidence references. |
| `INS-014` | Resolution submissions must validate expected evidence and authoritative revisions. |
| `INS-015` | Stale resolution previews must be rejected or regenerated. |
| `INS-016` | Original conflicting operations must remain immutable. |
| `INS-017` | Transport retries must preserve resolution operation identity. |
| `INS-018` | Resolution success must require authoritative commit evidence. |
| `INS-019` | Local pending resolution must not appear as authoritative success. |
| `INS-020` | Dependency graphs must distinguish observed relationships from inferred relationships. |
| `INS-021` | Concurrent events must not be presented as an invented total causal order. |
| `INS-022` | Bulk resolution must not bypass individual authorization and validation. |
| `INS-023` | Domain invariants must remain enforced. |
| `INS-024` | Financial journal history must not be rewritten by generic merging. |
| `INS-025` | Inventory quantities must not be arbitrarily overwritten by manual merging. |
| `INS-026` | CRDT metadata must not be edited through unrestricted JSON controls. |
| `INS-027` | Conflict payloads must respect field-level authorization. |
| `INS-028` | Large evidence payloads must be processed within resource limits. |
| `INS-029` | Graphs must have accessible non-graph alternatives. |
| `INS-030` | No fabricated conflict metrics or recommendations. |
| `INS-031` | No unresolved P0 or P1 findings at phase completion. |

## Algorithm Selection
- **Structural JSON / 3-way diff:** Reuses `@synclab/algorithms`'s canonical `computeStructuralDiff`, `computeThreeWayDiff`, and `pathsOverlap`.
- **Line-level text diff:** Bounded Myers shortest-edit-script algorithm (`computeLineDiff`) with explicit `maxLines` and `maxEdits` caps (`O((N+M)D)` worst case, guarded to prevent UI hangs) and explicit `truncated` flag. Not a sequence CRDT or collaborative OT engine.
- **Dependency analysis:** Reuses `DependencyGraph` and `analyzeConflictDependencies` (`O(V + E)`).
