# DevOps, CI/CD & Release Standards

## Reproducible Environments

- Commit `pnpm-lock.yaml` and pin `packageManager` and `engines.node` in root `package.json`.
- Use `--frozen-lockfile` in CI and reproducible installs.
- Separate development, testing, and production configurations and secrets.
- Preserve a working native Node.js workflow on both Windows (PowerShell) and Unix-like systems; use Docker only where it adds immediate value and document availability assumptions.

## CI/CD & GitHub Actions

- Enforce quality gates in CI: frozen-lockfile install, format check, lint, typecheck, tests, build, and dependency audit where supported.
- Grant **least-privilege permissions** (e.g., `permissions: { contents: read }`).
- Never expose secrets to untrusted pull requests (e.g., fork PRs).
- Pin/review GitHub Actions versions carefully.
- Distinguish **local verification** from **remote CI verification** — never claim a GitHub Actions workflow passed unless it actually ran remotely.

## Operations & Releases

- Do not deploy automatically, publish packages, or mutate production infrastructure without explicit authorization.
- Define semantic versioning, changelogs, migration/rollback steps, health/readiness endpoints, structured telemetry (OpenTelemetry in later phases), and operational recovery runbooks before release.
