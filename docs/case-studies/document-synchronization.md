# Case Study: Conservative Document Synchronization (Notes)

- **Engine:** `detectNoteBodyConflict()` (`packages/core/src/domains/collaboration.ts`)
- **Runner:** `runNoteConflictScenario()`

## Design

Notes demonstrates offline plain-text editing with conservative field-level three-way conflict detection:

- Disjoint `title` vs `body` edits merge cleanly.
- Concurrent `body` edits flag `/body` in `overlappingPaths` for manual review instead of silently discarding text.
- Plain-text `<textarea>` avoids XSS and arbitrary HTML execution.

## Limitation

SyncLab does **not** implement a collaborative sequence CRDT (e.g., Yjs/Automerge) for Google Docs-style character-by-character editing.
