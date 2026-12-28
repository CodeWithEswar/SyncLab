# ADR-0066: Fixed Key-Hash Prefix Partitioning for Merkle Trees

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 20 — Distributed Consistency & Convergence Engine

## Context

Naive positional Merkle partitioning (splitting sorted arrays into halves) shifts every downstream bucket whenever a single record is inserted or removed, inflating diff traffic across replicas.

## Decision

1. Partition Merkle leaf buckets using the first `maxDepth` byte segments modulo `branchingFactor` of `SHA-256("synclab.merkle-key.v1\0" + collectionId + "\0" + recordId)` (`CONS-024`).
2. Materialize only non-empty buckets along each root-to-leaf path, storing sorted leaf entries inside each bucket and sorting child keys by UTF-16 code units.
3. Enforce explicit bounds (`maxRecords`, `maxNodes`, `maxVisitedNodes`) and `AbortSignal` cancellation (`CONS-025`, `CONS-034`).
4. Use a correctness-first full-build baseline before introducing incremental tree updates.

## Consequences

- Inserting or deleting a record only mutates its own root-to-leaf path; neighboring buckets remain stable and identical between replicas.
- Memory stays `O(N)` for sparse datasets even when virtual bucket capacity is large.
- Worst-case comparison remains `O(N + M)` when every branch diverges; logarithmic comparison is NOT claimed unconditionally.
