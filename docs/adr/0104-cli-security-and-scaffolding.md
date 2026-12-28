# ADR-0104: Safe Scaffolding, Terminal Sanitization & Browser Boundary

- **Status:** Accepted
- **Date:** 2026-12-28
- **Phase:** 32 — Developer CLI

## Context

Project scaffolding and terminal rendering expose path traversal, silent overwrite, prototype pollution, and ANSI/OSC control-sequence injection risks.

## Decision

1. `safeResolveDestination()` restricts scaffolding targets to `^[a-z0-9][a-z0-9_-]{1,63}$` inside `rootDir`; `scaffoldProject()` uses `flag: 'wx'` and rejects existing directories (`CLI-016`, `CLI-017`).
2. `sanitizeTerminalText()` strips ANSI/CSI, OSC, `\r`, and control characters before terminal emission (`CLI-020`).
3. `apps/web` CLI Explorer uses a static browser-safe command mirror and never imports `@synclab/cli` or executes server shell commands.

## Consequences

- Eliminates path-escape, overwrite, prototype-pollution, and terminal-escape classes cleanly.
