# ADR-0030: RFC 8785 Canonical Serialization & Web Crypto SHA-256 Fingerprints

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** Phase 08 — Versioned Synchronization Protocol

## Context

`JSON.stringify()` depends on object key insertion order, making naive hashes fragile across JavaScript engines and retries. Using `node:crypto` would break browser isomorphism.

## Decision

- Implement a zero-dependency RFC 8785-aligned JSON canonicalizer (`canonicalizeJson()`): recursive UTF-16 key sort, `-0` -> `0`, array order preserved, Unicode preserved verbatim, strict rejection of non-finite numbers, `undefined`, functions, symbols, bigints, circular refs, and prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
- Compute deterministic SHA-256 digests using standard **Web Crypto** (`crypto.subtle.digest('SHA-256', ...)`) so Node.js and browsers produce bit-identical fingerprints with zero Node-only imports.
- Exclude volatile transport metadata (`requestId`, `batchId`, retry attempts, `createdAt`, tokens, trace context) from fingerprints.

## Consequences

- **Positive:** Cross-platform deterministic fingerprints ready for Phase 13 idempotency enforcement.
- **Negative:** Fingerprints are equality digests only — never digital signatures or proof of identity.
