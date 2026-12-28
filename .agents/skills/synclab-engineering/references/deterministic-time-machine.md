# Deterministic Time Machine & Event Replay Reference (`TIME-001`–`TIME-030`)

> Permanent governance for SyncLab's isolated experiment recording, virtual clock, deterministic replay, snapshot consistency, historical reconstruction, experiment forking, and replay sandbox security.

> Note: Rule IDs use `TIME-001`–`TIME-030` (rather than `TM-*`) to avoid colliding with Threat Model IDs `TM-001`–`TM-212` in [`docs/security/threat-model.md`](../../../../docs/security/threat-model.md).

## Mandatory Rules

| Rule | Requirement |
| :--- | :--- |
| `TIME-001` | Historical inspection must never modify live authoritative state. |
| `TIME-002` | Replay execution must use isolated environments. |
| `TIME-003` | Recorded events must remain immutable. |
| `TIME-004` | Historical evidence must not be fabricated. |
| `TIME-005` | Missing events must remain explicitly unavailable. |
| `TIME-006` | Event ordering must follow documented replay semantics. |
| `TIME-007` | Recorded observation order must not be confused with distributed causality. |
| `TIME-008` | Virtual time must remain separate from wall-clock time. |
| `TIME-009` | Authentication expiry must not depend on simulation time. |
| `TIME-010` | Deterministic execution must use controlled inputs. |
| `TIME-011` | Seeded randomness must use versioned algorithms. |
| `TIME-012` | External nondeterministic inputs must be recorded or explicitly unsupported. |
| `TIME-013` | Live network execution must not be advertised as fully deterministic. |
| `TIME-014` | Snapshots must represent consistent state boundaries. |
| `TIME-015` | Snapshot checksums must use versioned canonicalization. |
| `TIME-016` | Historical reconstruction must preserve original event identities. |
| `TIME-017` | Backward navigation must not reverse live transactions. |
| `TIME-018` | Forked experiments must receive independent execution identities. |
| `TIME-019` | Original experiment history must remain immutable after forking. |
| `TIME-020` | Replay must preserve domain invariants. |
| `TIME-021` | Financial history must not be rewritten through historical controls. |
| `TIME-022` | Replay must never dispatch production side effects. |
| `TIME-023` | Replay verification must distinguish complete, partial, and incompatible evidence. |
| `TIME-024` | Imported experiments must be treated as untrusted data. |
| `TIME-025` | Replay must enforce resource limits. |
| `TIME-026` | Replay artifacts must respect tenant isolation. |
| `TIME-027` | Diagnostic redaction must not silently alter replay semantics. |
| `TIME-028` | Snapshot cleanup must preserve required reconstruction dependencies. |
| `TIME-029` | Playback cancellation must release associated resources. |
| `TIME-030` | No unresolved P0 or P1 findings at phase completion. |

## Core Architectural Principles
- **Snapshot + Forward Apply:** Backward navigation never reverses live transactions; it locates the nearest verified snapshot via binary search (`O(log S)`) and replays forward strictly inside an isolated sandbox.
- **No Arbitrary Execution:** Breakpoints use structured declarative predicates only (`eval`/`Function` prohibited); scheduler actions dispatch solely through registered handlers.
- **Honest Divergence Search:** First-divergence lookup scans verification boundaries linearly rather than assuming state mismatches are monotonic.
