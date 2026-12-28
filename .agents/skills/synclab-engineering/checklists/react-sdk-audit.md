# React Integration SDK, Hooks, Lifecycle & Packaging Audit Checklist

Use when auditing Phase 33 or any change to `@synclab/react`, providers, external stores, hooks, or the React Integration Studio.

## Architecture & Store Correctness

- [ ] `@synclab/react` declares `react` strictly as a `peerDependency` (no bundled duplicate React).
- [ ] Context carries stable client/store references only — never high-frequency mutable state (`RCT-020`).
- [ ] `getSnapshot()` returns referentially stable cached objects until changed (`RCT-006`).
- [ ] `getServerSnapshot()` touches zero browser globals (`RCT-023`).
- [ ] Every subscription reference-counts and cleans up deterministically (`RCT-005`).
- [ ] Hooks outside `<SyncProvider>` throw an explicit documented error.

## Lifecycle & Safety

- [ ] `ownership="external"` never disposes caller-owned clients (`RCT-019`).
- [ ] React StrictMode double-effects create zero duplicate durable mutations (`RCT-007`).
- [ ] Component unmount never deletes pending durable operations (`RCT-017`, `RCT-019`).
- [ ] Network failures never erase durable local records (`RCT-014`, `RCT-015`).
- [ ] Local commit vs authoritative acknowledgement remain distinct (`RCT-012`, `RCT-013`).
- [ ] `SyncErrorBoundary` never clears databases or outboxes on reset.

## Packaging & Release

- [ ] `packages/react/package.json` keeps `private: true` until authorized publish (`RCT-029`).
- [ ] `npm pack --dry-run` contains only `dist/**`, `README.md`, and `package.json` (`RCT-028`).
- [ ] Unresolved P0/P1 findings count = 0 (`RCT-030`).
