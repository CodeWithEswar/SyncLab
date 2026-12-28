# Developer Documentation Accuracy, Security & Accessibility Audit Checklist

Use when auditing Phase 35 or any update to documentation portals, API references, interactive visualizers, contributor files, or `scripts/check-docs.mjs`.

## Accuracy & Source Alignment

- [ ] Every documented method, hook, error code, and CLI command matches live exports (`DOC-001`–`003`).
- [ ] Zero fabricated benchmark numbers, testimonials, release dates, or security emails (`DOC-007`, `DOC-008`).
- [ ] Local persistence vs authoritative acknowledgement, at-least-once delivery, and CRDT limits are stated explicitly (`DOC-009`–`015`).
- [ ] Interactive visualizers reuse real `@synclab/algorithms` implementations (`DOC-018`).

## Security & Privacy

- [ ] Zero credentials or private workspace data inside docs or search indexes (`DOC-016`, `DOC-022`).
- [ ] Zero untrusted MDX compilation or `dangerouslySetInnerHTML` (`DOC-017`).
- [ ] `SECURITY.md` notes missing disclosure email as a release blocker if unconfigured.

## Quality Automation & Accessibility

- [ ] `node scripts/check-docs.mjs` passes with 0 broken links and required files present (`DOC-028`).
- [ ] Docs portal supports keyboard navigation, non-color indicators, and passes `axe-core` (`DOC-019`, `DOC-020`).
- [ ] Unresolved P0/P1 findings count = 0 (`DOC-030`).
