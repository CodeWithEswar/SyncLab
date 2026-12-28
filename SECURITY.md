# Security Policy

## Supported Versions

SyncLab is currently in **prerelease development** (`0.1.0-alpha.1` workspace packages, `private: true`). No public npm packages or production hosted deployments have been published yet.

## Reporting a Vulnerability

> **Release Blocker Notice:** No dedicated private security contact email has been configured by the repository owner yet. Do **not** disclose exploitable vulnerabilities in public issues. Before any public release, configure a private GitHub Security Advisory channel or verified security contact email here.

When reporting a vulnerability privately, please include:

- Affected package, route, or migration file.
- Minimal reproduction steps using synthetic data.
- Expected vs actual security boundary behavior.
- Potential impact (cross-tenant exposure, credential leakage, data corruption, DoS, etc.).

## Security Guarantees & Boundaries

- Never store `SUPABASE_SECRET_KEY`, service-role keys, or OAuth client secrets in browser bundles or CLI arguments.
- Client-side UI controls and `PluginContext` are **not** security boundaries; authoritative authorization and RLS belong on the server and PostgreSQL.
- See the living [Threat Model](./docs/security/threat-model.md) for tracked threats and mitigations.
