# GitHub & Version Control Workflow

Permanent version-control standards for SyncLab across all phases and future contributions.

## Repository Rules

- Preserve existing repository history. Never force-push or rewrite shared branches.
- Always inspect the configured remote (`git remote -v`) — never invent or hardcode URLs.
- Never reset, stash-drop, or discard unrelated user changes without authorization.
- Never commit credentials, tokens, private keys, or real `.env` files.
- Never commit `node_modules/`, build outputs (`dist/`, `.turbo/`), or local SQLite DBs unless explicitly required.
- Never include sensitive values in commit messages or PR descriptions.
- Never silently change repository visibility, branch protection rules, or publish releases/packages without explicit approval.
- A prior push does **not** automatically authorize future pushes. Commit and push only when explicitly authorized.

## Branching Strategy

Use a lightweight feature-branch workflow suited to solo development and future contributors:

- `main` — verified, stable history.
- Feature / work branches:
  - `feat/phase-XX-<slug>` (e.g., `feat/phase-02-design-system`)
  - `fix/<short-description>` (e.g., `fix/component-overflow`)
  - `refactor/<scope>` (e.g., `refactor/shared-ui`)
  - `docs/<topic>` (e.g., `docs/architecture`)
  - `security/<topic>` (e.g., `security/dependency-review`)

Inspect existing branches (`git branch -a`) and working-tree status before switching branches. Never switch branches if doing so would risk uncommitted changes.

## Commit Standards (Conventional Commits)

Structure commits as coherent, verified units of change (avoid one giant mixed commit or noisy micro-commits):

```text
feat(ui): establish graphite design tokens
feat(ui): implement accessible component primitives
feat(ui): introduce responsive layout utilities
feat(ui): add shared motion and feedback systems
test(ui): verify component accessibility
docs(ui): document design system architecture
chore(ci): validate shared UI package
```

## Phase Completion Workflow

At the end of every phase:

1. Inspect `git status` and `git diff`.
2. Review changed files for scope creep and dead code.
3. Run applicable quality checks (`format:check`, `lint`, `typecheck`, `check:boundaries`, `test`, `build`).
4. Scan changes for accidental secrets or private env files.
5. Review dependency and `pnpm-lock.yaml` changes (`pnpm audit`).
6. Update the phase report under `docs/phases/`.
7. Prepare coherent Conventional Commit messages.
8. Commit only when authorized.
9. Push only when explicitly authorized.
10. Verify remote CI status when accessible — never claim remote CI passed unless it actually executed successfully.
