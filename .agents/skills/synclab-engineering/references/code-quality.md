# Code Quality & TypeScript Standards

## TypeScript Strictness

Enable strict compiler flags in shared configs:

- `strict: true`
- `noUncheckedIndexedAccess: true`
- `exactOptionalPropertyTypes: true`
- `noImplicitOverride: true`
- `noFallthroughCasesInSwitch: true`
- `forceConsistentCasingInFileNames: true`
- `isolatedModules: true` where applicable

Match `module` / `moduleResolution` to each runtime (browser bundler vs Node.js ESM vs library declarations). Do not apply browser globals to Node.js packages or rely on runtime-incompatible path aliases.

## Coding Standards

- **No unsafe shortcuts:** Avoid `any`, unsafe type assertions (`as unknown as T`), unchecked external data, `@ts-ignore` / `@ts-expect-error` to bypass real errors, and undocumented lint suppressions.
- **Explicit boundary validation:** Validate all external data (env vars, HTTP payloads, storage records, messages) with Zod or equivalent runtime guards.
- **Domain clarity:** Use descriptive domain-specific names, pure functions for algorithms, discriminated unions for lifecycle states and results, and exhaustive `switch` checks (`never`).
- **Control flow & cohesion:** Avoid deep nesting, magic numbers, duplicated constants, and oversized components/services. Keep functions focused on a single responsibility.
- **Error discipline:** Never swallow exceptions. Preserve `cause` when wrapping errors. Return typed error results or structured errors appropriate to the layer.
- **Resource lifecycle:** Clean up timers, event listeners, subscriptions, AbortControllers, and Web Workers. Support cancellation for interruptible operations.
- **Honesty & hygiene:** Remove dead code and unused imports. Never disguise placeholder implementations as working functionality. Never hardcode credentials, tokens, or environment-specific endpoints. Document non-obvious algorithms, invariants, and trade-offs rather than writing trivial comments.
