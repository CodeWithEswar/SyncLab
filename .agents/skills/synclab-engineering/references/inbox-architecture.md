# Persistent Inbox Architecture

Rules for staging, validating, deduplicating, and isolating incoming authoritative changes (`QUE-020`–`QUE-024`).

## Identity & Deduplication

- Every incoming change envelope is validated at entry with `@synclab/protocol`'s `changeEnvelopeV1Schema`.
- Deduplication uses the authoritative composite identity `(workspace_id, project_id, stream_id, change_sequence)`.
- Sequence numbers are compared as decimal strings parsed with `BigInt` — never IEEE-754 floating-point numbers or string lexicographical order.
- If a duplicate `(stream_id, change_sequence)` arrives with identical payload fingerprint, mark receipt as deduplicated without duplicating rows.
- If a duplicate `(stream_id, change_sequence)` arrives with **incompatible content** (different fingerprint or record identity), never overwrite silently — quarantine the conflicting receipt and surface an integrity error.

## Inbox State Machine

Valid states: `received`, `validated`, `ready`, `applied`, `blocked`, `quarantined`.

- Receipt (`received`/`validated`) does **not** mean local application succeeded (`QUE-021`).
- Durable checkpoints advance strictly across contiguous `applied` sequences only (`QUE-022`).
- Keep inbox entries isolated by database scope (`account_id`, `workspace_id`, `project_id`, `device_id`) (`QUE-023`).
