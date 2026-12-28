# Canonical Serialization & Operation Fingerprints

## RFC 8785 Canonical JSON Rules

- Object properties sorted lexicographically by UTF-16 code unit order (recursive).
- Arrays preserve element order verbatim.
- `-0` normalizes to `0`; non-finite numbers (`NaN`, `Infinity`, `-Infinity`) rejected.
- `undefined`, functions, symbols, `bigint`, and circular references rejected.
- Dangerous prototype-pollution keys (`__proto__`, `constructor`, `prototype`) rejected at validation boundary.
- Unicode strings preserved without silent NFC/NFD normalization.
- Identical output across Node.js and modern browsers.

## Operation Fingerprint Specification (SHA-256)

Computed via Web Crypto `crypto.subtle.digest('SHA-256', utf8Bytes(canonicalJson))`:

- **Included immutable fields:** `protocolVersion`, `operationId`, `workspaceId`, `projectId`, `deviceId`, `collectionId`, `recordId`, `operation` (`type` + `payload` for create/update), `baseRevision`, `schemaVersion`.
- **Excluded volatile transport fields:** `requestId`, `batchId`, retry attempt counter, transmission timestamp, `createdAt`, auth tokens, trace/correlation headers.

> A fingerprint is a **deterministic integrity/equality digest**, NOT a digital signature or proof of user identity. Servers must always compute fingerprints independently before idempotency checks (Phase 13).
