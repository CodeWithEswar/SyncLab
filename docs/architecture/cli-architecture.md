# SyncLab Developer CLI Architecture

`@synclab/cli` (`synclab` v`0.1.0-alpha.1`, `private: true`) wraps `@synclab/sdk` and `@synclab/core` with a typed command registry, read-only doctor checks, safe scaffolding, structured output envelopes, and static shell completions.

## Module Layout

- `apps/cli/src/contracts.ts` — `CLI_VERSION`, `EXIT_CODES`, `cliConfigSchema`, `COMMAND_REGISTRY`.
- `apps/cli/src/security.ts` — `sanitizeTerminalText`, `safeResolveDestination`, `quotePosixArg`, `quotePowerShellArg`, `hasPrototypePollutionKey`, `redactConfigObject`, `safeJsonStringify`.
- `apps/cli/src/scaffolding.ts` — `node`, `browser`, and `minimal` project templates using real `@synclab/sdk` imports (`--dry-run` supported, zero secrets, refuses overwrites).
- `apps/cli/src/cli.ts` — Pure callable `runCli()` with strict `stdout`/`stderr` separation.
- `apps/cli/src/bin/synclab.ts` — `#!/usr/bin/env node` executable entry point with safe `SIGINT` handling (`130`).

## Browser Boundary

The `/cli` Explorer in `apps/web` provides a visual command builder, reference, exit codes, and CI recipe viewer without importing `node:*` modules or executing shell commands.

## Related Documents

- [Governance Reference (`CLI-001`–`030`)](../../.agents/skills/synclab-engineering/references/cli-architecture.md)
- [CLI Threat Model](../security/cli-threat-model.md)
- [ADR-0102](../adr/0102-cli-architecture-and-zero-bloat.md)
- [ADR-0103](../adr/0103-cli-output-envelope-and-exit-codes.md)
- [ADR-0104](../adr/0104-cli-security-and-scaffolding.md)
