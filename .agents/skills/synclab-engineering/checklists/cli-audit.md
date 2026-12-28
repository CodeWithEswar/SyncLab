# Developer CLI Command, Security, Automation & Packaging Audit Checklist

Use when auditing Phase 32 or any subsequent change to `@synclab/cli`, scaffolding templates, exit codes, CI workflows, or the browser CLI Explorer.

## Architecture & Output

- [ ] Importing `@synclab/cli` never triggers automatic command execution (`CLI-024`).
- [ ] Help output reflects actual registered commands (`CLI-025`).
- [ ] JSON output goes strictly to `stdout`; diagnostics go to `stderr` (`CLI-005`, `CLI-006`).
- [ ] BigInt values serialize safely as decimal strings (no `JSON.stringify` crash).
- [ ] Documented exit codes match actual process exit status (`CLI-007`).
- [ ] `NO_COLOR` / `--no-color` and non-interactive mode never block for input (`CLI-004`, `CLI-019`).

## Security & Safety

- [ ] Untrusted text sanitized against ANSI/CSI, OSC, and `\r` injection (`CLI-020`).
- [ ] Zero shell interpolation or `eval` (`CLI-021`).
- [ ] Scaffolding blocks `..` traversal, symlink escapes, secrets, and silent overwrites (`CLI-016`, `CLI-017`).
- [ ] Configuration validated strictly via Zod, rejects prototype-pollution keys, and redacts secrets (`CLI-008`, `CLI-018`).
- [ ] `synclab doctor` is strictly read-only.
- [ ] Browser CLI Explorer imports zero `node:` modules and executes zero server shell commands.

## Packaging & Release

- [ ] `apps/cli/package.json` keeps `private: true` until authorized publish (`CLI-029`).
- [ ] `npm pack --dry-run` contains only `dist/**`, `README.md`, and `package.json` (`CLI-028`).
- [ ] Real child-process binary tests pass on the advertised runtime.
- [ ] Unresolved P0/P1 findings count = 0 (`CLI-030`).
