# Developer CLI Security Threat Model

- **Phase:** 32 — Developer CLI
- **Master Threat Register:** [threat-model.md](./threat-model.md) (`TM-237`–`TM-244`)

| ID       | Threat                                          | Severity | Control                                                                                                    | Verification                                     |
| :------- | :---------------------------------------------- | :------: | :--------------------------------------------------------------------------------------------------------- | :----------------------------------------------- |
| `TM-237` | Terminal ANSI / OSC / CR escape injection       |    P1    | `sanitizeTerminalText()` strips CSI, OSC, C0/C1, and `\r` (`CLI-020`)                                      | `cli.test.ts` (unit + PBT)                       |
| `TM-238` | Scaffolding path traversal & silent overwrite   |    P0    | `safeResolveDestination()` + `flag: 'wx'` + `existsSync` refusal (`CLI-016`, `017`)                        | `cli.test.ts`                                    |
| `TM-239` | Config prototype pollution & secret printout    |    P0    | `hasPrototypePollutionKey()` + `cliConfigSchema.strict()` + `redactConfigObject()` (`CLI-008`, `018`)      | `cli.test.ts`                                    |
| `TM-240` | Shell injection in command builder / completion |    P0    | Zero `shell: true` / `exec` / `eval`; `quotePosixArg` / `quotePowerShellArg` (`CLI-021`)                   | `cli.test.ts` & `CliExplorerPage.tsx`            |
| `TM-241` | JSON stdout corruption breaking CI parsers      |    P1    | Strict `stdout`/`stderr` split + BigInt-safe `safeJsonStringify()` (`CLI-005`, `006`)                      | `cli.test.ts` (process test)                     |
| `TM-242` | Fabricated convergence / remote runner status   |    P1    | `verify convergence` returns `inconclusive` (`10`); `doctor` marks API `BLOCKED` (`CLI-026`)               | `cli.test.ts`                                    |
| `TM-243` | Browser CLI executing server shell commands     |    P0    | Static command preview only; zero `node:` imports in `apps/web`                                            | `check-boundaries.mjs` & `cli-explorer.test.tsx` |
| `TM-244` | Accidental npm publish or tarball secret leak   |    P0    | `private: true`, strict `"files": ["dist", "README.md"]`, verified `npm pack --dry-run` (`CLI-028`, `029`) | `npm pack --dry-run`                             |
