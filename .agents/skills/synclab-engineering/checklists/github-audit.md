# GitHub & Version Control Audit Checklist

- [ ] Configured remote inspected (`git remote -v`); no hardcoded/invented URLs.
- [ ] Branch name follows convention and preserves existing `main` history.
- [ ] No force-push, destructive reset, or discarded unrelated user changes.
- [ ] Working tree and `git diff` reviewed for scope, hygiene, and dead code.
- [ ] No secrets, tokens, private keys, `.env` files, `node_modules/`, or `dist/` staged/committed.
- [ ] Dependency and `pnpm-lock.yaml` changes reviewed and audited (`pnpm audit`).
- [ ] Commits follow Conventional Commits and represent coherent, verified changes.
- [ ] No unauthorized push, release, package publish, visibility change, or branch-protection change.
- [ ] Phase report accurately states Git status, commit status, push status, and remote CI status.
