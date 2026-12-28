# ADR-0084: Bounded Myers Line-Level Text Diff

- **Status:** Accepted (Phase 26)
- **Date:** 2026-12-28

## Context

Developers investigating note and structured record conflicts benefit from visual line-by-line diffs. Unbounded quadratic diff implementations can freeze the browser main thread on large payloads, and visual diffs must never be confused with collaborative sequence CRDT merging.

## Decision

Implement a single pure, deterministic Myers shortest-edit-script line diff (`computeLineDiff`) inside `@synclab/algorithms/src/diff/text-diff.ts` with explicit `maxLines` (`2,000`) and `maxEditDistance` (`1,000`) bounds. Exceeding either cap returns `truncated: true` with an explicit reason (`INS-009`, `INS-028`).

## Consequences

Reconstructs target text identically on all non-truncated inputs (verified via `fast-check` PBT) and prevents browser DoS on oversized documents.
