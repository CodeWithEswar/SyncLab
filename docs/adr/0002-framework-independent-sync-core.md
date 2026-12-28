# ADR-0002: Framework-Independent Synchronization Core

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/protocol`, `packages/algorithms`, `packages/core`, adapters

## Context

SyncLab must run synchronization logic across browser clients, Node.js servers/CLIs, tests, and simulated virtual devices without locking core invariants to React, Fastify, or Supabase SDKs.

## Decision

Keep `packages/protocol`, `packages/algorithms`, and `packages/core` strictly framework-independent pure TypeScript packages. Connect storage and transport via typed adapter contracts (dependency inversion).

## Alternatives Considered

1. **Embedding sync logic directly in React hooks / Fastify handlers:** Prevents reuse, deterministic virtual-clock simulation, and clean SDK packaging.
2. **Binding core directly to Supabase SDK types:** Creates vendor lock-in and makes local/offline SQLite unit testing harder.

## Consequences & Trade-Offs

- **Positive:** Reusable across browser, Node.js, simulator, and SDK; fast deterministic unit and property-based testing.
- **Negative / Risks:** Small upfront cost to define explicit adapter interfaces.

## Verification Plan

`scripts/check-boundaries.mjs` rejects React, Fastify, Supabase, or `better-sqlite3` dependencies inside `@synclab/core`, `@synclab/protocol`, and `@synclab/algorithms`.
