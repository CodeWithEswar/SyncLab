# ADR-0056: RFC 6901 JSON Pointers & Conservative Array Comparison

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 17 — Advanced Conflict Detection Engine

## Context

Ambiguous dot-separated paths break on keys containing dots or slashes, and guessing array element identity by index silently corrupts ordered lists during concurrent edits.

## Decision

1. Represent all field paths as RFC 6901 JSON Pointers (`~` → `~0`, `/` → `~1`) inside `@synclab/algorithms`.
2. Detect ancestor/descendant structural overlap (`/address` vs `/address/city`) via `pathsOverlap()`.
3. Use iterative, depth-bounded (`maxDepth = 16`, `maxEntries = 500`) traversal rejecting `__proto__`, `constructor`, and `prototype`.
4. Use conservative whole-array replacement semantics until Phase 19 introduces explicit sequence CRDTs.

## Consequences

- Unambiguous paths, zero stack overflow on deeply nested inputs, and zero silent array corruption.
